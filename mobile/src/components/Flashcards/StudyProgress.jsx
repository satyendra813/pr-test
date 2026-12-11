import React from 'react';
import { View, Text } from 'react-native';
import { Play, Target, Clock, TrendingUp, CheckCircle, XCircle } from 'lucide-react-native';
import { colors } from '../../constants/colors';

const StatBox = ({ icon: Icon, value, label, color, bgColor }) => (
    <View className={`flex-1 p-3 rounded-xl items-center justify-center mx-1 ${bgColor} border border-${color}-200`}>
        <View className="flex-row items-center mb-1">
            <Icon size={16} color={colors[color]} />
            <Text className={`text-lg font-bold ml-1 text-${color}-700`}>{value}</Text>
        </View>
        <Text className="text-xs text-gray-500 font-medium">{label}</Text>
    </View>
);

const StudyProgress = ({
    studySession,
    currentCardIndex,
    totalCards,
    currentAccuracy,
    progressPercentage,
}) => {
    const formatTime = (seconds) => {
        const minutes = Math.floor(seconds / 60);
        const remainingSeconds = seconds % 60;
        return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
    };

    return (
        <View className="mb-4">
            {/* Main Progress Section */}
            <View className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 mb-4">
                <View className="flex-row justify-between items-center mb-3">
                    <View className="flex-row items-center">
                        <Play size={18} color={colors.primary} />
                        <Text className="ml-2 font-bold text-gray-900">Study Progress</Text>
                    </View>
                    <View className="bg-primary px-3 py-1 rounded-full">
                        <Text className="text-white text-xs font-bold">
                            Card {currentCardIndex + 1} of {totalCards}
                        </Text>
                    </View>
                </View>

                {/* Progress Bar */}
                <View className="h-2 bg-gray-100 rounded-full mb-4 overflow-hidden">
                    <View
                        className="h-full bg-primary rounded-full"
                        style={{ width: `${progressPercentage}%` }}
                    />
                </View>

                {/* Stats Grid */}
                <View className="flex-row justify-between">
                    <StatBox
                        icon={Target}
                        value={`${currentAccuracy}%`}
                        label="Accuracy"
                        color="success"
                        bgColor="bg-green-50"
                    />
                    <StatBox
                        icon={CheckCircle}
                        value={studySession.correctAnswers}
                        label="Correct"
                        color="primary"
                        bgColor="bg-blue-50"
                    />
                    <StatBox
                        icon={XCircle}
                        value={studySession.completedCards - studySession.correctAnswers}
                        label="Incorrect"
                        color="danger"
                        bgColor="bg-red-50"
                    />
                    <StatBox
                        icon={Clock}
                        value={formatTime(studySession.timeSpent)}
                        label="Time"
                        color="warning"
                        bgColor="bg-yellow-50"
                    />
                </View>
            </View>

            {/* Streak Section */}
            {studySession.streak > 0 && (
                <View className="bg-green-500 p-3 rounded-xl shadow-sm flex-row items-center justify-center">
                    <TrendingUp size={20} color="white" />
                    <Text className="text-white font-bold ml-2 text-base">
                        {studySession.streak} Card{studySession.streak !== 1 ? 's' : ''} Streak! 🔥
                    </Text>
                </View>
            )}
        </View>
    );
};

export default StudyProgress;
