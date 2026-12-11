import React from 'react';
import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { Play, Brain, ArrowLeft, BookOpen } from 'lucide-react-native';
import { colors } from '../../constants/colors';

const StatBox = ({ value, label, color, bgColor }) => (
    <View className={`flex-1 p-3 rounded-xl items-center justify-center mx-1 ${bgColor}`}>
        <Text className={`text-xl font-bold text-${color}-600`}>{value}</Text>
        <Text className="text-xs text-gray-500 font-medium">{label}</Text>
    </View>
);

const StartStudyModal = ({ deck, flashcards, onStart, onCancel }) => {
    const reviewedCount = flashcards.filter(card => card.reviewCount > 0).length;

    const avgAccuracy = flashcards.length > 0
        ? Math.round(flashcards.reduce((acc, card) => {
            const accuracy = card.reviewCount > 0
                ? (card.correctCount / card.reviewCount) * 100
                : 0;
            return acc + accuracy;
        }, 0) / flashcards.length)
        : 0;

    return (
        <View className="flex-1 bg-white">
            {/* Header */}
            <View className="bg-primary p-6 pt-12 rounded-b-[30px] shadow-md">
                <View className="flex-row items-center mb-4">
                    <Play size={24} color="white" />
                    <Text className="text-white text-2xl font-bold ml-2">Ready to Study?</Text>
                </View>
                <View className="items-center py-4">
                    <View className="w-20 h-20 bg-white/20 rounded-full items-center justify-center mb-4 backdrop-blur-sm">
                        <Brain size={40} color="white" />
                    </View>
                    <Text className="text-white text-xl font-bold text-center">{deck?.name}</Text>
                    {deck?.description && (
                        <Text className="text-white/80 text-center mt-2">{deck.description}</Text>
                    )}
                </View>
            </View>

            <ScrollView className="flex-1 p-6">
                {/* Stats */}
                <View className="flex-row justify-between mb-6">
                    <StatBox
                        value={flashcards.length}
                        label="Total Cards"
                        color="primary"
                        bgColor="bg-blue-50"
                    />
                    <StatBox
                        value={reviewedCount}
                        label="Reviewed"
                        color="success"
                        bgColor="bg-green-50"
                    />
                    <StatBox
                        value={`${avgAccuracy}%`}
                        label="Avg Accuracy"
                        color="warning"
                        bgColor="bg-yellow-50"
                    />
                </View>

                {/* Study Tips */}
                <View className="bg-blue-50 p-4 rounded-xl border border-blue-100 mb-6">
                    <View className="flex-row items-center mb-2">
                        <BookOpen size={18} color={colors.primary} />
                        <Text className="text-primary font-bold ml-2">Study Tips</Text>
                    </View>
                    <View className="space-y-2">
                        <Text className="text-gray-600">• Take your time to think about each answer</Text>
                        <Text className="text-gray-600">• Be honest about your knowledge level</Text>
                        <Text className="text-gray-600">• Review cards you got wrong more frequently</Text>
                    </View>
                </View>

                {/* Actions */}
                <View className="gap-3 mt-auto">
                    <TouchableOpacity
                        onPress={onStart}
                        className="w-full bg-primary py-4 rounded-xl flex-row justify-center items-center shadow-md"
                    >
                        <Play size={20} color="white" className="mr-2" />
                        <Text className="text-white font-bold text-lg ml-2">Start Studying</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        onPress={onCancel}
                        className="w-full bg-gray-100 py-4 rounded-xl flex-row justify-center items-center"
                    >
                        <ArrowLeft size={20} color={colors.secondary} className="mr-2" />
                        <Text className="text-gray-700 font-bold text-lg ml-2">Cancel</Text>
                    </TouchableOpacity>
                </View>
            </ScrollView>
        </View>
    );
};

export default StartStudyModal;
