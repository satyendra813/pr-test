import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { LogOut, FileText, Brain, Award, Target, TrendingUp, Flame, Lightbulb } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { getDashboardStats, getRecentActivity, getPerformanceData } from '../../services/dashboardService';
import { LineChart } from 'react-native-gifted-charts';

const StatCard = ({ title, value, icon: Icon, color, loading }) => (
    <View className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex-1 mx-1">
        <View className={`w-10 h-10 rounded-full items-center justify-center mb-3 bg-${color}-100`}>
            <Icon size={20} color={colors[color]} />
        </View>
        {loading ? (
            <ActivityIndicator size="small" color={colors[color]} />
        ) : (
            <Text className="text-2xl font-bold text-gray-900">{value}</Text>
        )}
        <Text className="text-gray-500 text-xs">{title}</Text>
    </View>
);

const QuickActionCard = ({ title, icon: Icon, color, onPress }) => (
    <TouchableOpacity
        onPress={onPress}
        className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex-row items-center mb-3"
    >
        <View className={`w-10 h-10 rounded-full items-center justify-center mr-4 bg-${color}-100`}>
            <Icon size={20} color={colors[color]} />
        </View>
        <Text className="text-gray-900 font-bold flex-1">{title}</Text>
    </TouchableOpacity>
);

const tips = [
    "Spaced repetition is key to long-term retention.",
    "Try to study at the same time every day to build a habit.",
    "Break complex topics into smaller, manageable chunks.",
    "Teach what you've learned to someone else to reinforce understanding.",
    "Take regular breaks using the Pomodoro technique.",
    "Stay hydrated and get enough sleep for better memory consolidation.",
    "Use mnemonics to remember difficult concepts."
];

const DashboardScreen = ({ navigation }) => {
    const { user, logout } = useAuth();
    const [stats, setStats] = useState(null);
    const [recentActivity, setRecentActivity] = useState([]);
    const [performanceData, setPerformanceData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [tip, setTip] = useState('');

    const fetchData = async () => {
        try {
            const [statsData, activityData, perfData] = await Promise.all([
                getDashboardStats(),
                getRecentActivity(),
                getPerformanceData()
            ]);
            setStats(statsData);
            setRecentActivity(activityData);
            // Transform performance data for chart if needed
            // Assuming perfData is array of { label, value }
            setPerformanceData(perfData.map(item => ({ value: item.score, label: item.date })));
        } catch (error) {
            console.error('Error fetching dashboard data:', error);
            setStats({
                totalNotes: 0,
                totalFlashcards: 0,
                totalQuizzes: 0,
                completedQuizzes: 0,
                averageScore: 0,
                streak: 0,
            });
            setRecentActivity([]);
            setPerformanceData([]);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => {
        fetchData();
        setTip(tips[Math.floor(Math.random() * tips.length)]);
    }, []);

    const onRefresh = () => {
        setRefreshing(true);
        fetchData();
        setTip(tips[Math.floor(Math.random() * tips.length)]);
    };

    const formatDate = (dateString) => {
        if (!dateString) return 'Just now';
        const date = new Date(dateString);
        return isNaN(date.getTime()) ? 'Just now' : date.toLocaleDateString();
    };

    return (
        <SafeAreaView className="flex-1 bg-gray-50">
            <ScrollView
                className="flex-1 p-6"
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            >
                <View className="flex-row justify-between items-center mb-6">
                    <View>
                        <Text className="text-2xl font-bold text-gray-900">Hi, {user?.firstName || 'User'}! 👋</Text>
                        <Text className="text-gray-500">Ready to learn something new?</Text>
                    </View>
                    <TouchableOpacity
                        onPress={logout}
                        className="bg-white p-2 rounded-full shadow-sm border border-gray-100"
                    >
                        <LogOut size={20} color={colors.danger} />
                    </TouchableOpacity>
                </View>

                {/* Study Streak */}
                <View className="bg-orange-50 p-4 rounded-2xl mb-6 flex-row items-center border border-orange-100">
                    <View className="bg-orange-100 p-3 rounded-full mr-4">
                        <Flame size={24} color={colors.warning} />
                    </View>
                    <View>
                        <Text className="text-orange-800 font-bold text-lg">{stats?.studyStreak || 0} Day Streak</Text>
                        <Text className="text-orange-600 text-sm">Keep it up! You're on fire! 🔥</Text>
                    </View>
                </View>

                <View className="flex-row justify-between mb-4">
                    <StatCard
                        title="Notes"
                        value={stats?.totalNotes || 0}
                        icon={FileText}
                        color="primary"
                        loading={loading}
                    />
                    <StatCard
                        title="Flashcards"
                        value={stats?.totalFlashcards || 0}
                        icon={Brain}
                        color="success"
                        loading={loading}
                    />
                </View>
                <View className="flex-row justify-between mb-8">
                    <StatCard
                        title="Quizzes"
                        value={stats?.totalQuizzes || 0}
                        icon={Award}
                        color="warning"
                        loading={loading}
                    />
                    <StatCard
                        title="Avg Score"
                        value={`${stats?.averageScore || 0}%`}
                        icon={Target}
                        color="info"
                        loading={loading}
                    />
                </View>

                {/* Study Tip */}
                <View className="bg-blue-50 p-4 rounded-2xl mb-8 border border-blue-100">
                    <View className="flex-row items-center mb-2">
                        <Lightbulb size={20} color={colors.primary} className="mr-2" />
                        <Text className="text-primary font-bold">Study Tip of the Day</Text>
                    </View>
                    <Text className="text-blue-800 italic">"{tip}"</Text>
                </View>

                <Text className="text-xl font-bold text-gray-900 mb-4">Performance Trend</Text>
                <View className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 mb-8 items-center">
                    {performanceData.length > 0 ? (
                        <LineChart
                            data={performanceData}
                            color={colors.primary}
                            thickness={3}
                            startFillColor="rgba(13, 110, 253, 0.3)"
                            endFillColor="rgba(13, 110, 253, 0.01)"
                            startOpacity={0.9}
                            endOpacity={0.2}
                            initialSpacing={0}
                            noOfSections={4}
                            yAxisColor="lightgray"
                            xAxisColor="lightgray"
                            rulesColor="gray"
                            rulesType="solid"
                            height={200}
                            width={300}
                            curved
                            isAnimated
                        />
                    ) : (
                        <View className="h-40 justify-center items-center">
                            <Text className="text-gray-400">No performance data yet</Text>
                        </View>
                    )}
                </View>

                <Text className="text-xl font-bold text-gray-900 mb-4">Recent Activity</Text>
                <View className="mb-8">
                    {recentActivity.length > 0 ? (
                        recentActivity.map((item, index) => (
                            <View key={index} className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 mb-2 flex-row items-center">
                                <View className={`w-10 h-10 rounded-full items-center justify-center mr-3 bg-${item.type === 'quiz' ? 'warning' : item.type === 'flashcard' ? 'success' : 'primary'}-100`}>
                                    {item.type === 'quiz' ? <Award size={20} color={colors.warning} /> :
                                        item.type === 'flashcard' ? <Brain size={20} color={colors.success} /> :
                                            <FileText size={20} color={colors.primary} />}
                                </View>
                                <View className="flex-1">
                                    <Text className="text-gray-900 font-bold">{item.title}</Text>
                                    <Text className="text-gray-500 text-xs">{formatDate(item.time)}</Text>
                                </View>
                                {item.score && (
                                    <Text className="text-success font-bold">{item.score}%</Text>
                                )}
                            </View>
                        ))
                    ) : (
                        <View className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 items-center">
                            <Text className="text-gray-400">No recent activity</Text>
                        </View>
                    )}
                </View>

                <Text className="text-xl font-bold text-gray-900 mb-4">Quick Actions</Text>
                <QuickActionCard
                    title="Create New Note"
                    icon={FileText}
                    color="primary"
                    onPress={() => navigation.navigate('NotesTab')}
                />
                <QuickActionCard
                    title="Start Study Session"
                    icon={Brain}
                    color="success"
                    onPress={() => navigation.navigate('FlashcardsTab')}
                />
                <QuickActionCard
                    title="Take a Quiz"
                    icon={Award}
                    color="warning"
                    onPress={() => navigation.navigate('QuizTab')}
                />

            </ScrollView>
        </SafeAreaView>
    );
};

export default DashboardScreen;
