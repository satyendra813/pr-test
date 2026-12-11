import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, SectionList, TouchableOpacity, RefreshControl, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Brain, Layers, Trash2, Zap, Target, TrendingUp, Sparkles, Edit2 } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { getDecks, deleteDeck, getAllFlashcards, deleteFlashcard } from '../../services/flashcardsService';
import { useFocusEffect } from '@react-navigation/native';

const StatCard = ({ title, value, icon: Icon, color }) => (
    <View className="bg-white p-3 rounded-xl shadow-sm border border-gray-100 flex-1 mx-1">
        <View className={`w-8 h-8 rounded-full items-center justify-center mb-2 bg-${color}-100`}>
            <Icon size={16} color={colors[color]} />
        </View>
        <Text className="text-xl font-bold text-gray-900">{value}</Text>
        <Text className="text-gray-500 text-[10px] uppercase font-bold tracking-wider">{title}</Text>
    </View>
);

const DeckCard = ({ deck, onPress, onDelete }) => (
    <TouchableOpacity
        onPress={onPress}
        onLongPress={onDelete}
        className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 mb-3 mx-4"
    >
        <View className="flex-row items-center mb-2">
            <View className="bg-green-100 p-2 rounded-lg mr-3">
                <Layers size={24} color={colors.success} />
            </View>
            <View className="flex-1">
                <Text className="text-lg font-bold text-gray-900">{deck.name}</Text>
                <Text className="text-xs text-gray-500">{deck.cardCount || 0} cards</Text>
            </View>
            <TouchableOpacity onPress={onDelete} className="p-2">
                <Trash2 size={20} color={colors.danger} />
            </TouchableOpacity>
        </View>
        {deck.description && (
            <Text className="text-gray-600 mt-1">{deck.description}</Text>
        )}
    </TouchableOpacity>
);

const FlashcardItem = ({ card, onEdit, onDelete }) => (
    <View className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 mb-3 mx-4">
        <View className="flex-row justify-between items-start mb-2">
            <View className="bg-gray-100 px-2 py-1 rounded-md">
                <Text className="text-xs text-gray-600 font-medium">{card.deckId?.name || "No Deck"}</Text>
            </View>
            <View className={`px-2 py-1 rounded-md ${card.difficulty === 'hard' ? 'bg-red-100' : card.difficulty === 'easy' ? 'bg-green-100' : 'bg-yellow-100'}`}>
                <Text className={`text-xs font-medium ${card.difficulty === 'hard' ? 'text-red-700' : card.difficulty === 'easy' ? 'text-green-700' : 'text-yellow-700'}`}>
                    {card.difficulty}
                </Text>
            </View>
        </View>

        <Text className="text-base font-bold text-gray-900 mb-1">{card.front}</Text>
        <Text className="text-sm text-gray-500 mb-3">{card.back}</Text>

        {card.reviewCount > 0 && (
            <View className="mb-3">
                <Text className="text-xs text-gray-400">
                    Accuracy: {Math.round((card.correctCount / card.reviewCount) * 100)}% ({card.correctCount}/{card.reviewCount})
                </Text>
            </View>
        )}

        <View className="flex-row justify-end space-x-2">
            <TouchableOpacity onPress={onEdit} className="p-2 bg-blue-50 rounded-full mr-2">
                <Edit2 size={16} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={onDelete} className="p-2 bg-red-50 rounded-full">
                <Trash2 size={16} color={colors.danger} />
            </TouchableOpacity>
        </View>
    </View>
);

const FlashcardsListScreen = ({ navigation }) => {
    const [decks, setDecks] = useState([]);
    const [allCards, setAllCards] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [stats, setStats] = useState({
        totalCards: 0,
        totalDecks: 0,
        avgAccuracy: 0,
        streak: 0
    });

    const fetchData = async () => {
        try {
            const [decksData, cardsData] = await Promise.all([
                getDecks(),
                getAllFlashcards().catch(() => [])
            ]);

            setDecks(decksData);
            setAllCards(cardsData);
            calculateStats(decksData, cardsData);
        } catch (error) {
            console.error('Error fetching flashcards data:', error);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const calculateStats = (decksData, cardsData) => {
        const totalDecks = decksData.length;
        const totalCards = cardsData.length;

        let avgAccuracy = 0;
        if (cardsData.length > 0) {
            const totalAccuracy = cardsData.reduce((acc, card) => {
                const accuracy = card.reviewCount > 0
                    ? (card.correctCount / card.reviewCount) * 100
                    : 0;
                return acc + accuracy;
            }, 0);
            avgAccuracy = Math.round(totalAccuracy / cardsData.length);
        }

        // Mock streak for now as it's usually user-level data
        const streak = 7; // Matching frontend mock for now

        setStats({ totalCards, totalDecks, avgAccuracy, streak });
    };

    useFocusEffect(
        useCallback(() => {
            fetchData();
        }, [])
    );

    const onRefresh = () => {
        setRefreshing(true);
        fetchData();
    };

    const handleDeleteDeck = (deck) => {
        Alert.alert(
            'Delete Deck',
            `Are you sure you want to delete "${deck.name}"?`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await deleteDeck(deck._id);
                            fetchData();
                        } catch (error) {
                            console.error('Error deleting deck:', error);
                            Alert.alert('Error', 'Failed to delete deck');
                        }
                    },
                },
            ]
        );
    };

    const handleDeleteCard = (card) => {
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
                            await deleteFlashcard(card._id);
                            fetchData();
                        } catch (error) {
                            console.error('Error deleting card:', error);
                            Alert.alert('Error', 'Failed to delete card');
                        }
                    },
                },
            ]
        );
    };

    const sections = [
        { title: 'Study Decks', data: decks, type: 'deck' },
        { title: 'All Cards', data: allCards, type: 'card' }
    ];

    return (
        <SafeAreaView className="flex-1 bg-gray-50">
            <View className="p-4 bg-white border-b border-gray-100 flex-row justify-between items-center">
                <Text className="text-2xl font-bold text-gray-900">Flashcards</Text>
                <View className="flex-row space-x-2">
                    <TouchableOpacity
                        onPress={() => navigation.navigate('GenerateFlashcards')}
                        className="bg-purple-100 p-2 rounded-full mr-2"
                    >
                        <Sparkles size={24} color={colors.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                        onPress={() => navigation.navigate('CreateDeck')}
                        className="bg-primary p-2 rounded-full"
                    >
                        <Plus size={24} color="white" />
                    </TouchableOpacity>
                </View>
            </View>

            {loading && !refreshing ? (
                <View className="flex-1 justify-center items-center">
                    <ActivityIndicator size="large" color={colors.primary} />
                </View>
            ) : (
                <SectionList
                    sections={sections}
                    keyExtractor={(item) => item._id}
                    ListHeaderComponent={
                        <View className="flex-row justify-between mb-6 mt-4 mx-4">
                            <StatCard
                                title="Cards"
                                value={stats.totalCards}
                                icon={Brain}
                                color="primary"
                            />
                            <StatCard
                                title="Decks"
                                value={stats.totalDecks}
                                icon={Layers}
                                color="success"
                            />
                            <StatCard
                                title="Accuracy"
                                value={`${stats.avgAccuracy}%`}
                                icon={Target}
                                color="info"
                            />
                            <StatCard
                                title="Streak"
                                value={stats.streak}
                                icon={Zap}
                                color="warning"
                            />
                        </View>
                    }
                    renderSectionHeader={({ section: { title, data } }) => (
                        data.length > 0 ? (
                            <Text className="text-xl font-bold text-gray-900 mb-3 mx-4 mt-2">{title}</Text>
                        ) : null
                    )}
                    renderItem={({ item, section }) => {
                        if (section.type === 'deck') {
                            return (
                                <DeckCard
                                    deck={item}
                                    onPress={() => navigation.navigate('Study', { deckId: item._id, deckName: item.name })}
                                    onDelete={() => handleDeleteDeck(item)}
                                />
                            );
                        } else {
                            return (
                                <FlashcardItem
                                    card={item}
                                    onEdit={() => navigation.navigate('AddCard', { card: item, deckId: item.deckId?._id })}
                                    onDelete={() => handleDeleteCard(item)}
                                />
                            );
                        }
                    }}
                    contentContainerClassName="pb-4"
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
                    ListEmptyComponent={
                        <View className="flex-1 justify-center items-center mt-20">
                            <Brain size={64} color={colors.secondary} opacity={0.5} />
                            <Text className="text-gray-500 mt-4 text-lg">No decks found</Text>
                            <Text className="text-gray-400 text-center mt-2 px-10">
                                Create a new deck or generate flashcards from your notes.
                            </Text>
                        </View>
                    }
                    stickySectionHeadersEnabled={false}
                />
            )}
        </SafeAreaView>
    );
};

export default FlashcardsListScreen;
