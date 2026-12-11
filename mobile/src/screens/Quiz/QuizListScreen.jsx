import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, RefreshControl, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Award, Clock, CheckCircle, Trash2, TrendingUp, Target, History } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { getQuizzes, deleteQuiz } from '../../services/quizService';
import { useFocusEffect } from '@react-navigation/native';
import QuizHistoryModal from '../../components/Quiz/QuizHistoryModal';

const StatCard = ({ title, value, icon: Icon, color }) => (
    <View className="bg-white p-3 rounded-xl shadow-sm border border-gray-100 flex-1 mx-1">
        <View className={`w-8 h-8 rounded-full items-center justify-center mb-2 bg-${color}-100`}>
            <Icon size={16} color={colors[color]} />
        </View>
        <Text className="text-xl font-bold text-gray-900">{value}</Text>
        <Text className="text-gray-500 text-[10px] uppercase font-bold tracking-wider">{title}</Text>
    </View>
);

const QuizCard = ({ quiz, onPress, onDelete, onHistory }) => (
    <TouchableOpacity
        onPress={onPress}
        onLongPress={onDelete}
        className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 mb-3"
    >
        <View className="flex-row justify-between items-start mb-2">
            <View className="flex-1 mr-2">
                <Text className="text-lg font-bold text-gray-900 numberOfLines={1}">{quiz.title}</Text>
                <Text className="text-xs text-gray-500 mt-1">{new Date(quiz.createdAt).toLocaleDateString()}</Text>
            </View>
            <View className="flex-row items-center">
                <View className="bg-purple-50 px-2 py-1 rounded-md mr-2">
                    <Text className="text-xs text-purple-600 font-medium">{quiz.questions?.length || 0} Qs</Text>
                </View>
                <TouchableOpacity onPress={onHistory} className="p-1 mr-1">
                    <History size={18} color={colors.secondary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={onDelete} className="p-1">
                    <Trash2 size={18} color={colors.danger} />
                </TouchableOpacity>
            </View>
        </View>
        {quiz.status === 'inprogress' ? (
            <View className="flex-row items-center mt-2">
                <Clock size={16} color={colors.primary} />
                <Text className="text-primary ml-1 font-bold">In Progress - Resume</Text>
            </View>
        ) : quiz.score !== undefined ? (
            <View className="flex-row items-center mt-2">
                <CheckCircle size={16} color={colors.success} />
                <Text className="text-success ml-1 font-bold">Score: {quiz.score}%</Text>
            </View>
        ) : (
            <View className="flex-row items-center mt-2">
                <Clock size={16} color={colors.warning} />
                <Text className="text-warning ml-1 font-bold">Not taken</Text>
            </View>
        )}
    </TouchableOpacity>
);



const QuizListScreen = ({ navigation }) => {
    const [quizzes, setQuizzes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [showHistory, setShowHistory] = useState(false);
    const [selectedQuizId, setSelectedQuizId] = useState(null);
    const [stats, setStats] = useState({
        total: 0,
        completed: 0,
        avgScore: 0,
        bestScore: 0
    });

    const fetchQuizzes = async () => {
        try {
            const data = await getQuizzes();
            setQuizzes(data);
            calculateStats(data);
        } catch (error) {
            console.error('Error fetching quizzes:', error);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const calculateStats = (data) => {
        const total = data.length;
        const completedQuizzes = data.filter(q => q.score !== undefined);
        const completed = completedQuizzes.length;

        let avgScore = 0;
        let bestScore = 0;

        if (completed > 0) {
            const totalScore = completedQuizzes.reduce((sum, q) => sum + q.score, 0);
            avgScore = Math.round(totalScore / completed);
            bestScore = Math.max(...completedQuizzes.map(q => q.score));
        }

        setStats({ total, completed, avgScore, bestScore });
    };

    useFocusEffect(
        useCallback(() => {
            fetchQuizzes();
        }, [])
    );

    const onRefresh = () => {
        setRefreshing(true);
        fetchQuizzes();
    };

    const handleDelete = (quiz) => {
        Alert.alert(
            'Delete Quiz',
            `Are you sure you want to delete "${quiz.title}"?`,
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await deleteQuiz(quiz._id);
                            fetchQuizzes();
                        } catch (error) {
                            console.error('Error deleting quiz:', error);
                            Alert.alert('Error', 'Failed to delete quiz');
                        }
                    },
                },
            ]
        );
    };

    return (
        <SafeAreaView className="flex-1 bg-gray-50">
            <View className="p-4 bg-white border-b border-gray-100 flex-row justify-between items-center">
                <Text className="text-2xl font-bold text-gray-900">My Quizzes</Text>
                <View className="flex-row space-x-2">
                    <TouchableOpacity
                        onPress={() => {
                            setSelectedQuizId(null);
                            setShowHistory(true);
                        }}
                        className="bg-gray-100 p-2 rounded-full mr-2"
                    >
                        <History size={24} color={colors.secondary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                        onPress={() => navigation.navigate('GenerateQuiz')}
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
                <FlatList
                    data={quizzes}
                    keyExtractor={(item) => item._id}
                    ListHeaderComponent={
                        <View className="flex-row justify-between mb-4 mt-2">
                            <StatCard
                                title="Total"
                                value={stats.total}
                                icon={Award}
                                color="primary"
                            />
                            <StatCard
                                title="Done"
                                value={stats.completed}
                                icon={CheckCircle}
                                color="success"
                            />
                            <StatCard
                                title="Avg Score"
                                value={`${stats.avgScore}%`}
                                icon={TrendingUp}
                                color="info"
                            />
                            <StatCard
                                title="Best"
                                value={`${stats.bestScore}%`}
                                icon={Target}
                                color="warning"
                            />
                        </View>
                    }
                    renderItem={({ item }) => (
                        <QuizCard
                            quiz={item}
                            onPress={() => {
                                if (item.status === 'inprogress') {
                                    navigation.navigate('QuizTake', { quizId: item._id, sessionId: item.activeSessionId });
                                } else if (item.score !== undefined) {
                                    navigation.navigate('QuizResult', { quizId: item._id, result: item });
                                } else {
                                    navigation.navigate('QuizTake', { quizId: item._id });
                                }
                            }}
                            onDelete={() => handleDelete(item)}
                            onHistory={() => {
                                setSelectedQuizId(item._id);
                                setShowHistory(true);
                            }}
                        />
                    )}
                    contentContainerClassName="p-4"
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
                    ListEmptyComponent={
                        <View className="flex-1 justify-center items-center mt-20">
                            <Award size={64} color={colors.secondary} opacity={0.5} />
                            <Text className="text-gray-500 mt-4 text-lg">No quizzes found</Text>
                            <Text className="text-gray-400 text-center mt-2 px-10">
                                Generate a new quiz from your notes to test your knowledge.
                            </Text>
                        </View>
                    }
                />
            )}
            <QuizHistoryModal
                visible={showHistory}
                onClose={() => {
                    setShowHistory(false);
                    setSelectedQuizId(null);
                }}
                quizId={selectedQuizId}
            />
        </SafeAreaView>
    );
};

export default QuizListScreen;
