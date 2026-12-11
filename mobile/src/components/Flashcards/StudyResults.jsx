import React from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Award, CheckCircle, Target, Clock, TrendingUp, Star, RotateCw, ArrowLeft } from 'lucide-react-native';
import { colors } from '../../constants/colors';

const StudyResults = ({
    sessionStats,
    totalCards,
    onRestart,
    onFinish,
}) => {
    const getPerformanceMessage = (accuracy) => {
        if (accuracy >= 90) {
            return {
                title: "Outstanding Performance! 🏆",
                message: "You're absolutely crushing it! This level of mastery is exceptional!",
                color: "success",
                icon: "🏆",
            };
        } else if (accuracy >= 80) {
            return {
                title: "Excellent Work! 🎉",
                message: "You're mastering this material! Keep up the fantastic progress!",
                color: "success",
                icon: "🎉",
            };
        } else if (accuracy >= 70) {
            return {
                title: "Great Progress! 💪",
                message: "You're doing really well! A bit more practice and you'll be unstoppable!",
                color: "warning",
                icon: "💪",
            };
        } else if (accuracy >= 60) {
            return {
                title: "Good Effort! 📚",
                message: "You're on the right track! Keep practicing to improve further!",
                color: "info",
                icon: "📚",
            };
        } else {
            return {
                title: "Keep Going! 🌱",
                message: "Every study session makes you stronger! Don't give up, you're learning!",
                color: "info",
                icon: "🌱",
            };
        }
    };

    const getAchievementBadges = (accuracy, streak) => {
        const badges = [];
        if (accuracy >= 90) badges.push({ name: "Perfect Score", icon: "🏆", color: "#FFD700" });
        if (accuracy >= 80) badges.push({ name: "High Achiever", icon: "⭐", color: "#FF6B6B" });
        if (streak >= 5) badges.push({ name: "Streak Master", icon: "🔥", color: "#FF8C42" });
        if (sessionStats.timeSpent < 1) badges.push({ name: "Speed Demon", icon: "⚡", color: "#4ECDC4" }); // Adjusted for minutes
        if (totalCards >= 20) badges.push({ name: "Marathon Runner", icon: "🏃", color: "#45B7D1" });
        return badges;
    };

    const accuracy = sessionStats.correct + sessionStats.incorrect > 0
        ? Math.round((sessionStats.correct / (sessionStats.correct + sessionStats.incorrect)) * 100)
        : 0;

    const performance = getPerformanceMessage(accuracy);
    const achievements = getAchievementBadges(accuracy, sessionStats.streak);
    const timeSpentMinutes = Math.ceil(sessionStats.timeSpent / 60);

    return (
        <ScrollView className="flex-1 bg-white" contentContainerClassName="p-6 pb-10">
            <View className="items-center mb-8 mt-4">
                <View className="w-24 h-24 rounded-full bg-green-100 items-center justify-center mb-4 shadow-sm">
                    <Text style={{ fontSize: 40 }}>{performance.icon}</Text>
                </View>
                <Text className={`text-2xl font-bold text-center text-${performance.color === 'success' ? 'green' : performance.color === 'warning' ? 'yellow' : 'blue'}-600 mb-2`}>
                    {performance.title}
                </Text>
                <Text className="text-gray-500 text-center text-base px-4">
                    {performance.message}
                </Text>
            </View>

            {/* Main Stats Cards */}
            <View className="flex-row justify-between mb-6">
                <View className="flex-1 bg-purple-500 p-4 rounded-xl items-center mx-1 shadow-sm">
                    <Text className="text-white text-2xl font-bold">{totalCards}</Text>
                    <Text className="text-white text-xs opacity-80 uppercase font-bold">Cards</Text>
                </View>
                <View className="flex-1 bg-green-500 p-4 rounded-xl items-center mx-1 shadow-sm">
                    <Text className="text-white text-2xl font-bold">{accuracy}%</Text>
                    <Text className="text-white text-xs opacity-80 uppercase font-bold">Accuracy</Text>
                </View>
                <View className="flex-1 bg-orange-500 p-4 rounded-xl items-center mx-1 shadow-sm">
                    <Text className="text-white text-2xl font-bold">{timeSpentMinutes}</Text>
                    <Text className="text-white text-xs opacity-80 uppercase font-bold">Minutes</Text>
                </View>
            </View>

            {/* Detailed Stats */}
            <View className="flex-row mb-6">
                <View className="flex-1 bg-blue-50 p-4 rounded-xl mr-2 border border-blue-100">
                    <View className="flex-row items-center mb-3">
                        <Target size={18} color={colors.primary} />
                        <Text className="text-primary font-bold ml-2">Breakdown</Text>
                    </View>
                    <View className="flex-row justify-between mb-2">
                        <Text className="text-gray-500">Correct</Text>
                        <Text className="font-bold text-green-600">{sessionStats.correct}</Text>
                    </View>
                    <View className="flex-row justify-between mb-2">
                        <Text className="text-gray-500">Incorrect</Text>
                        <Text className="font-bold text-red-500">{sessionStats.incorrect}</Text>
                    </View>
                    <View className="flex-row justify-between">
                        <Text className="text-gray-500">Best Streak</Text>
                        <Text className="font-bold text-primary">{sessionStats.bestStreak || sessionStats.streak}</Text>
                    </View>
                </View>

                <View className="flex-1 bg-green-50 p-4 rounded-xl ml-2 border border-green-100">
                    <View className="flex-row items-center mb-3">
                        <TrendingUp size={18} color={colors.success} />
                        <Text className="text-green-700 font-bold ml-2">Insights</Text>
                    </View>
                    <View className="flex-row justify-between mb-2">
                        <Text className="text-gray-500">Speed</Text>
                        <Text className="font-bold text-green-600">{(totalCards / (timeSpentMinutes || 1)).toFixed(1)}/m</Text>
                    </View>
                    <View className="flex-row justify-between mb-2">
                        <Text className="text-gray-500">Rating</Text>
                        <Text className="font-bold text-green-600">
                            {accuracy >= 80 ? "Excellent" : accuracy >= 60 ? "Good" : "Practice"}
                        </Text>
                    </View>
                </View>
            </View>

            {/* Achievements */}
            {achievements.length > 0 && (
                <View className="mb-8">
                    <View className="flex-row items-center justify-center mb-4">
                        <Star size={20} color={colors.warning} />
                        <Text className="text-lg font-bold text-gray-900 ml-2">Achievements Unlocked!</Text>
                    </View>
                    <View className="flex-row flex-wrap justify-center gap-2">
                        {achievements.map((badge, index) => (
                            <View
                                key={index}
                                className="flex-row items-center px-3 py-2 rounded-full border mb-2 mx-1"
                                style={{ backgroundColor: `${badge.color}20`, borderColor: badge.color }}
                            >
                                <Text className="mr-2">{badge.icon}</Text>
                                <Text style={{ color: badge.color, fontWeight: '600' }}>{badge.name}</Text>
                            </View>
                        ))}
                    </View>
                </View>
            )}

            {/* Actions */}
            <View className="gap-3">
                <TouchableOpacity
                    onPress={onRestart}
                    className="w-full bg-white border border-primary py-4 rounded-xl flex-row justify-center items-center"
                >
                    <RotateCw size={20} color={colors.primary} className="mr-2" />
                    <Text className="text-primary font-bold text-lg ml-2">Study Again</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    onPress={onFinish}
                    className="w-full bg-primary py-4 rounded-xl flex-row justify-center items-center shadow-md"
                >
                    <CheckCircle size={20} color="white" className="mr-2" />
                    <Text className="text-white font-bold text-lg ml-2">Finish Session</Text>
                </TouchableOpacity>
            </View>
        </ScrollView>
    );
};

export default StudyResults;
