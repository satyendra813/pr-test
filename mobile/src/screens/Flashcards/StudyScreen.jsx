import React, { useState, useRef, useEffect } from 'react';
import { View, Text, TouchableOpacity, Animated, Dimensions, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Check, X, RotateCw, Plus, Trash2, Edit2 } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { getFlashcards, reviewCard, deleteFlashcard } from '../../services/flashcardsService';
import StartStudyModal from '../../components/Flashcards/StartStudyModal';
import StudyProgress from '../../components/Flashcards/StudyProgress';
import StudyResults from '../../components/Flashcards/StudyResults';

const SCREEN_WIDTH = Dimensions.get('window').width;

const StudyScreen = ({ route, navigation }) => {
    const { deckId, deckName } = route.params;
    const [cards, setCards] = useState([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [loading, setLoading] = useState(true);
    const [isFlipped, setIsFlipped] = useState(false);
    const flipAnimation = useRef(new Animated.Value(0)).current;

    // New State for Study Session
    const [showStartModal, setShowStartModal] = useState(true);
    const [showResults, setShowResults] = useState(false);
    const [studySession, setStudySession] = useState({
        totalCards: 0,
        completedCards: 0,
        correctAnswers: 0,
        startTime: null,
        isCompleted: false,
        streak: 0,
        timeSpent: 0,
        bestStreak: 0
    });

    useEffect(() => {
        fetchCards();
    }, [deckId]);

    // Timer Effect
    useEffect(() => {
        let interval;
        if (studySession.startTime && !studySession.isCompleted && !showResults) {
            interval = setInterval(() => {
                setStudySession(prev => ({
                    ...prev,
                    timeSpent: Math.round((new Date() - prev.startTime) / 1000)
                }));
            }, 1000);
        }
        return () => clearInterval(interval);
    }, [studySession.startTime, studySession.isCompleted, showResults]);

    const fetchCards = async () => {
        try {
            const data = await getFlashcards(deckId);
            setCards(data);
            setStudySession(prev => ({ ...prev, totalCards: data.length }));
        } catch (error) {
            console.error('Error fetching cards:', error);
            Alert.alert('Error', 'Failed to load flashcards');
            navigation.goBack();
        } finally {
            setLoading(false);
        }
    };

    const startSession = () => {
        setStudySession({
            totalCards: cards.length,
            completedCards: 0,
            correctAnswers: 0,
            startTime: new Date(),
            isCompleted: false,
            streak: 0,
            timeSpent: 0,
            bestStreak: 0
        });
        setCurrentIndex(0);
        setIsFlipped(false);
        flipAnimation.setValue(0);
        setShowStartModal(false);
    };

    const flipCard = () => {
        if (isFlipped) {
            Animated.spring(flipAnimation, {
                toValue: 0,
                friction: 8,
                tension: 10,
                useNativeDriver: true,
            }).start();
        } else {
            Animated.spring(flipAnimation, {
                toValue: 180,
                friction: 8,
                tension: 10,
                useNativeDriver: true,
            }).start();
        }
        setIsFlipped(!isFlipped);
    };

    const handleResponse = async (isCorrect) => {
        const currentCard = cards[currentIndex];

        // Update Session Stats
        const newStreak = isCorrect ? studySession.streak + 1 : 0;
        const newCorrectAnswers = studySession.correctAnswers + (isCorrect ? 1 : 0);

        setStudySession(prev => ({
            ...prev,
            completedCards: prev.completedCards + 1,
            correctAnswers: newCorrectAnswers,
            streak: newStreak,
            bestStreak: Math.max(newStreak, prev.bestStreak)
        }));

        try {
            await reviewCard(currentCard._id, isCorrect);

            if (currentIndex < cards.length - 1) {
                // Reset flip before moving to next card
                if (isFlipped) {
                    flipCard();
                    setTimeout(() => setCurrentIndex(prev => prev + 1), 200);
                } else {
                    setCurrentIndex(prev => prev + 1);
                }
            } else {
                setStudySession(prev => ({ ...prev, isCompleted: true }));
                setShowResults(true);
            }
        } catch (error) {
            console.error('Error reviewing card:', error);
        }
    };

    const restartSession = () => {
        startSession();
        setShowResults(false);
    };

    const handleDeleteCard = () => {
        const currentCard = cards[currentIndex];
        Alert.alert(
            'Delete Card',
            'Are you sure you want to delete this card?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await deleteFlashcard(currentCard._id);
                            const newCards = cards.filter(c => c._id !== currentCard._id);
                            if (newCards.length === 0) {
                                setCards([]);
                                navigation.goBack();
                            } else {
                                setCards(newCards);
                                setStudySession(prev => ({ ...prev, totalCards: newCards.length }));
                                if (currentIndex >= newCards.length) {
                                    setCurrentIndex(newCards.length - 1);
                                }
                                if (isFlipped) {
                                    flipAnimation.setValue(0);
                                    setIsFlipped(false);
                                }
                            }
                        } catch (error) {
                            console.error('Error deleting card:', error);
                            Alert.alert('Error', 'Failed to delete card');
                        }
                    },
                },
            ]
        );
    };

    const frontInterpolate = flipAnimation.interpolate({
        inputRange: [0, 180],
        outputRange: ['0deg', '180deg'],
    });

    const backInterpolate = flipAnimation.interpolate({
        inputRange: [0, 180],
        outputRange: ['180deg', '360deg'],
    });

    const frontAnimatedStyle = {
        transform: [{ rotateY: frontInterpolate }],
    };

    const backAnimatedStyle = {
        transform: [{ rotateY: backInterpolate }],
    };

    if (loading) {
        return (
            <View className="flex-1 justify-center items-center bg-white">
                <ActivityIndicator size="large" color={colors.primary} />
            </View>
        );
    }

    if (showStartModal) {
        return (
            <StartStudyModal
                deck={{ name: deckName, description: 'Study Session' }} // Pass deck info
                flashcards={cards}
                onStart={startSession}
                onCancel={() => navigation.goBack()}
            />
        );
    }

    if (showResults) {
        return (
            <StudyResults
                sessionStats={{
                    correct: studySession.correctAnswers,
                    incorrect: studySession.completedCards - studySession.correctAnswers,
                    streak: studySession.streak,
                    bestStreak: studySession.bestStreak,
                    timeSpent: studySession.timeSpent,
                    accuracy: Math.round((studySession.correctAnswers / studySession.completedCards) * 100) || 0
                }}
                totalCards={studySession.totalCards}
                onRestart={restartSession}
                onFinish={() => navigation.goBack()}
            />
        );
    }

    if (cards.length === 0) {
        return (
            <SafeAreaView className="flex-1 bg-white justify-center items-center p-6">
                <Text className="text-xl text-gray-500 text-center mb-4">No cards in this deck yet.</Text>
                <TouchableOpacity
                    onPress={() => navigation.goBack()}
                    className="bg-primary px-6 py-3 rounded-xl"
                >
                    <Text className="text-white font-bold">Go Back</Text>
                </TouchableOpacity>
            </SafeAreaView>
        );
    }

    const currentCard = cards[currentIndex];
    const currentAccuracy = studySession.completedCards > 0
        ? Math.round((studySession.correctAnswers / studySession.completedCards) * 100)
        : 0;
    const progressPercentage = (studySession.completedCards / studySession.totalCards) * 100;

    return (
        <SafeAreaView className="flex-1 bg-gray-50">
            <View className="flex-row items-center p-4">
                <TouchableOpacity onPress={() => navigation.goBack()} className="p-2">
                    <ArrowLeft size={24} color={colors.secondary} />
                </TouchableOpacity>
                <Text className="text-lg font-bold text-gray-900 ml-2 flex-1" numberOfLines={1}>{deckName}</Text>
                <View className="flex-row items-center">
                    <TouchableOpacity
                        onPress={() => navigation.navigate('AddCard', { deckId, card: currentCard })}
                        className="mr-2 p-2"
                    >
                        <Edit2 size={24} color={colors.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                        onPress={handleDeleteCard}
                        className="mr-2 p-2"
                    >
                        <Trash2 size={24} color={colors.danger} />
                    </TouchableOpacity>
                    <TouchableOpacity
                        onPress={() => navigation.navigate('AddCard', { deckId })}
                        className="p-2"
                    >
                        <Plus size={24} color={colors.primary} />
                    </TouchableOpacity>
                </View>
            </View>

            <View className="px-4">
                <StudyProgress
                    studySession={studySession}
                    currentCardIndex={currentIndex}
                    totalCards={cards.length}
                    currentAccuracy={currentAccuracy}
                    progressPercentage={progressPercentage}
                />
            </View>

            <View className="flex-1 justify-center items-center px-6 pb-4">
                <TouchableOpacity activeOpacity={1} onPress={flipCard} className="w-full h-full max-h-[400px]">
                    <View className="w-full h-full relative">
                        <Animated.View
                            className="absolute w-full h-full bg-white rounded-3xl shadow-lg justify-center items-center p-6 backface-hidden border border-gray-100"
                            style={[frontAnimatedStyle, { backfaceVisibility: 'hidden' }]}
                        >
                            <Text className="text-2xl text-center font-medium text-gray-800">{currentCard.front}</Text>
                            <Text className="absolute bottom-6 text-gray-400 text-sm font-medium">Tap to flip</Text>
                        </Animated.View>

                        <Animated.View
                            className="absolute w-full h-full bg-blue-50 rounded-3xl shadow-lg justify-center items-center p-6 backface-hidden border border-blue-100"
                            style={[backAnimatedStyle, { backfaceVisibility: 'hidden' }]}
                        >
                            <Text className="text-2xl text-center font-medium text-gray-800">{currentCard.back}</Text>
                        </Animated.View>
                    </View>
                </TouchableOpacity>
            </View>

            <View className="flex-row justify-around items-center px-6 pb-8">
                <TouchableOpacity
                    onPress={() => handleResponse(false)}
                    className="bg-red-100 p-4 rounded-full shadow-sm border border-red-200"
                >
                    <X size={32} color={colors.danger} />
                </TouchableOpacity>

                <TouchableOpacity
                    onPress={flipCard}
                    className="bg-gray-100 p-3 rounded-full border border-gray-200"
                >
                    <RotateCw size={24} color={colors.secondary} />
                </TouchableOpacity>

                <TouchableOpacity
                    onPress={() => handleResponse(true)}
                    className="bg-green-100 p-4 rounded-full shadow-sm border border-green-200"
                >
                    <Check size={32} color={colors.success} />
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
};

export default StudyScreen;
