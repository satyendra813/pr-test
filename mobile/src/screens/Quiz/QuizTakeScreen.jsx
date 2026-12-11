import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Alert, ActivityIndicator, Dimensions, PanResponder } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, CheckCircle, Circle, Clock, Flag, ChevronLeft, ChevronRight, Globe } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { startQuiz, submitQuiz } from '../../services/quizService';
import CustomButton from '../../components/common/CustomButton';

const SCREEN_WIDTH = Dimensions.get('window').width;

const QuizTakeScreen = ({ route, navigation }) => {
    const { quizId, sessionId: initialSessionId } = route.params;
    const [quiz, setQuiz] = useState(null);
    const [sessionId, setSessionId] = useState(initialSessionId);
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [answers, setAnswers] = useState({});
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [timeLeft, setTimeLeft] = useState(0);
    const [markedForReview, setMarkedForReview] = useState({});
    const [language, setLanguage] = useState('en');
    const scrollViewRef = useRef(null);

    const panResponder = useRef(
        PanResponder.create({
            onMoveShouldSetPanResponder: (evt, gestureState) => {
                // Activate only for horizontal swipes
                return Math.abs(gestureState.dx) > Math.abs(gestureState.dy) && Math.abs(gestureState.dx) > 30;
            },
            onPanResponderRelease: (evt, gestureState) => {
                if (gestureState.dx > 50) {
                    handlePrevious();
                } else if (gestureState.dx < -50) {
                    handleNext();
                }
            },
        })
    ).current;

    useEffect(() => {
        initializeQuiz();
    }, []);

    useEffect(() => {
        let timer;
        if (timeLeft > 0 && !submitting) {
            timer = setInterval(() => {
                setTimeLeft((prev) => {
                    if (prev <= 1) {
                        clearInterval(timer);
                        handleSubmit(true); // Auto-submit
                        return 0;
                    }
                    return prev - 1;
                });
            }, 1000);
        }
        return () => clearInterval(timer);
    }, [timeLeft, submitting]);

    const initializeQuiz = async () => {
        try {
            const data = await startQuiz(quizId, initialSessionId);
            setQuiz(data.quiz);
            setSessionId(data.sessionId);

            // Set timer
            if (data.quiz.timeLimit) {
                // If backend returns remaining time (data.remainingTime), use it
                const duration = data.remainingTime || (data.quiz.timeLimit * 60);
                setTimeLeft(duration);
            }
        } catch (error) {
            console.error('Error starting quiz:', error);
            Alert.alert('Error', 'Failed to load quiz');
            navigation.goBack();
        } finally {
            setLoading(false);
        }
    };

    const formatTime = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    };

    const handleOptionSelect = (option) => {
        setAnswers({
            ...answers,
            [currentQuestionIndex]: option,
        });
    };

    const toggleMarkForReview = () => {
        setMarkedForReview(prev => ({
            ...prev,
            [currentQuestionIndex]: !prev[currentQuestionIndex]
        }));
    };

    const toggleLanguage = () => {
        setLanguage(prev => prev === 'en' ? 'hi' : 'en');
    };

    const handleNext = () => {
        if (quiz && currentQuestionIndex < quiz.questions.length - 1) {
            setCurrentQuestionIndex(prev => prev + 1);
        }
    };

    const handlePrevious = () => {
        if (currentQuestionIndex > 0) {
            setCurrentQuestionIndex(prev => prev - 1);
        }
    };

    const jumpToQuestion = (index) => {
        setCurrentQuestionIndex(index);
    };

    const handleSubmit = async (autoSubmit = false) => {
        if (!autoSubmit && Object.keys(answers).length < quiz.questions.length) {
            Alert.alert(
                'Incomplete Quiz',
                'You have unanswered questions. Are you sure you want to submit?',
                [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Submit', onPress: () => processSubmit() }
                ]
            );
            return;
        }
        processSubmit();
    };

    const processSubmit = async () => {
        setSubmitting(true);
        try {
            // Map answers to { questionId: answerText }
            const submissionAnswers = {};
            quiz.questions.forEach((q, index) => {
                if (answers[index]) {
                    submissionAnswers[q._id] = answers[index];
                }
            });

            const result = await submitQuiz(quizId, submissionAnswers, sessionId);
            navigation.replace('QuizResult', { quizId, result });
        } catch (error) {
            console.error('Error submitting quiz:', error);
            Alert.alert('Error', 'Failed to submit quiz');
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <View className="flex-1 justify-center items-center bg-white">
                <ActivityIndicator size="large" color={colors.primary} />
            </View>
        );
    }

    const currentQuestion = quiz.questions[currentQuestionIndex];
    const progress = ((Object.keys(answers).length) / quiz.questions.length) * 100;

    const questionText = (language === 'hi' && currentQuestion.textHindi) ? currentQuestion.textHindi : currentQuestion.text;
    const options = (language === 'hi' && currentQuestion.optionsHindi) ? currentQuestion.optionsHindi : currentQuestion.options;

    return (
        <SafeAreaView className="flex-1 bg-white">
            {/* Header */}
            <View className="flex-row items-center p-4 border-b border-gray-100 justify-between">
                <TouchableOpacity onPress={() => navigation.goBack()} className="p-2">
                    <ArrowLeft size={24} color={colors.secondary} />
                </TouchableOpacity>

                {timeLeft > 0 && (
                    <View className={`flex-row items-center px-3 py-1 rounded-full ${timeLeft < 60 ? 'bg-red-100' : 'bg-blue-50'}`}>
                        <Clock size={16} color={timeLeft < 60 ? colors.danger : colors.primary} />
                        <Text className={`ml-2 font-bold ${timeLeft < 60 ? 'text-danger' : 'text-primary'}`}>
                            {formatTime(timeLeft)}
                        </Text>
                    </View>
                )}

                <View className="flex-row items-center">
                    <TouchableOpacity onPress={toggleLanguage} className="p-2 mr-2">
                        <Globe size={24} color={language === 'hi' ? colors.primary : colors.secondary} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={toggleMarkForReview} className="p-2">
                        <Flag
                            size={24}
                            color={markedForReview[currentQuestionIndex] ? colors.warning : colors.secondary}
                            fill={markedForReview[currentQuestionIndex] ? colors.warning : 'none'}
                        />
                    </TouchableOpacity>
                </View>
            </View>

            {/* Progress Bar */}
            <View className="h-1 bg-gray-100 w-full">
                <View
                    className="h-full bg-primary"
                    style={{ width: `${progress}%` }}
                />
            </View>

            {/* Question Navigation */}
            <View className="h-14 border-b border-gray-100">
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: 16, alignItems: 'center' }}
                >
                    {quiz.questions.map((_, index) => {
                        const isAnswered = answers[index] !== undefined;
                        const isCurrent = currentQuestionIndex === index;
                        const isMarked = markedForReview[index];

                        return (
                            <TouchableOpacity
                                key={index}
                                onPress={() => jumpToQuestion(index)}
                                className={`w-8 h-8 rounded-full items-center justify-center mr-3 border ${isCurrent ? 'bg-primary border-primary' :
                                    isMarked ? 'bg-warning border-warning' :
                                        isAnswered ? 'bg-blue-50 border-blue-200' : 'bg-white border-gray-300'
                                    }`}
                            >
                                <Text className={`text-xs font-bold ${isCurrent ? 'text-white' :
                                    isMarked ? 'text-white' :
                                        isAnswered ? 'text-primary' : 'text-gray-500'
                                    }`}>
                                    {index + 1}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </View>

            <View className="flex-1" {...panResponder.panHandlers}>
                <ScrollView className="flex-1 p-6">
                    <View className="flex-row justify-between items-start mb-6">
                        <Text className="text-gray-500 font-medium">
                            Question {currentQuestionIndex + 1} of {quiz.questions.length}
                        </Text>
                        {markedForReview[currentQuestionIndex] && (
                            <View className="bg-warning px-2 py-1 rounded">
                                <Text className="text-white text-xs font-bold">Marked for Review</Text>
                            </View>
                        )}
                    </View>

                    <Text className="text-xl font-bold text-gray-900 mb-8 leading-8">
                        {questionText}
                    </Text>

                    {options.map((option, index) => {
                        const isSelected = answers[currentQuestionIndex] === option;
                        return (
                            <TouchableOpacity
                                key={index}
                                onPress={() => handleOptionSelect(option)}
                                className={`flex-row items-center p-4 rounded-xl border mb-3 ${isSelected ? 'bg-blue-50 border-primary' : 'bg-white border-gray-200'
                                    }`}
                            >
                                <View className={`w-6 h-6 rounded-full border items-center justify-center mr-3 ${isSelected ? 'border-primary bg-primary' : 'border-gray-300'
                                    }`}>
                                    {isSelected && <CheckCircle size={16} color="white" />}
                                </View>
                                <Text className={`flex-1 text-lg ${isSelected ? 'text-primary font-medium' : 'text-gray-700'}`}>
                                    {option}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </View>

            {/* Footer Navigation */}
            <View className="p-4 border-t border-gray-100 flex-row justify-between items-center bg-white">
                <TouchableOpacity
                    onPress={handlePrevious}
                    disabled={currentQuestionIndex === 0}
                    className={`flex-row items-center px-4 py-3 rounded-xl ${currentQuestionIndex === 0 ? 'opacity-50' : ''
                        }`}
                >
                    <ChevronLeft size={24} color={colors.secondary} />
                    <Text className="text-gray-600 font-bold ml-1">Prev</Text>
                </TouchableOpacity>

                {currentQuestionIndex === quiz.questions.length - 1 ? (
                    <CustomButton
                        title={submitting ? "Submitting..." : "Submit Quiz"}
                        onPress={() => handleSubmit(false)}
                        loading={submitting}
                        className="w-40"
                    />
                ) : (
                    <TouchableOpacity
                        onPress={handleNext}
                        className="flex-row items-center bg-primary px-6 py-3 rounded-xl"
                    >
                        <Text className="text-white font-bold mr-1">Next</Text>
                        <ChevronRight size={24} color="white" />
                    </TouchableOpacity>
                )}
            </View>
        </SafeAreaView>
    );
};

export default QuizTakeScreen;
