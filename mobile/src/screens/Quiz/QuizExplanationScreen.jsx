import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Dimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, CheckCircle, XCircle, ChevronLeft, ChevronRight, BookOpen } from 'lucide-react-native';
import { colors } from '../../constants/colors';

const QuizExplanationScreen = ({ route, navigation }) => {
    const { questions } = route.params;
    const [currentIndex, setCurrentIndex] = useState(0);

    const currentQuestion = questions[currentIndex];
    const isCorrect = currentQuestion.isCorrect;

    const handleNext = () => {
        if (currentIndex < questions.length - 1) {
            setCurrentIndex(prev => prev + 1);
        }
    };

    const handlePrevious = () => {
        if (currentIndex > 0) {
            setCurrentIndex(prev => prev - 1);
        }
    };

    return (
        <SafeAreaView className="flex-1 bg-white">
            {/* Header */}
            <View className="flex-row items-center p-4 border-b border-gray-100">
                <TouchableOpacity onPress={() => navigation.goBack()} className="p-2">
                    <ArrowLeft size={24} color={colors.secondary} />
                </TouchableOpacity>
                <Text className="text-lg font-bold text-gray-900 ml-2">Explanations</Text>
            </View>

            <ScrollView className="flex-1 p-6">
                {/* Question Number */}
                <Text className="text-gray-500 font-medium mb-4">
                    Question {currentIndex + 1} of {questions.length}
                </Text>

                {/* Question Text */}
                <Text className="text-xl font-bold text-gray-900 mb-6 leading-8">
                    {currentQuestion.text}
                </Text>

                {/* User Answer Status */}
                <View className={`p-4 rounded-xl border mb-6 ${isCorrect ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                    <View className="flex-row items-center mb-2">
                        {isCorrect ? (
                            <CheckCircle size={20} color={colors.success} />
                        ) : (
                            <XCircle size={20} color={colors.danger} />
                        )}
                        <Text className={`ml-2 font-bold ${isCorrect ? 'text-success' : 'text-danger'}`}>
                            {isCorrect ? 'Correct Answer' : 'Incorrect Answer'}
                        </Text>
                    </View>
                    <Text className="text-gray-700">
                        Your answer: <Text className="font-bold">{currentQuestion.userAnswer}</Text>
                    </Text>
                    {!isCorrect && (
                        <Text className="text-gray-700 mt-1">
                            Correct answer: <Text className="font-bold">{currentQuestion.correctAnswer}</Text>
                        </Text>
                    )}
                </View>

                {/* Explanation */}
                <View className="bg-blue-50 p-4 rounded-xl border border-blue-100">
                    <View className="flex-row items-center mb-2">
                        <BookOpen size={20} color={colors.primary} />
                        <Text className="ml-2 font-bold text-primary">Explanation</Text>
                    </View>
                    <Text className="text-gray-700 leading-6">
                        {currentQuestion.explanation || "No explanation provided for this question."}
                    </Text>
                </View>
            </ScrollView>

            {/* Footer Navigation */}
            <View className="p-4 border-t border-gray-100 flex-row justify-between items-center bg-white">
                <TouchableOpacity
                    onPress={handlePrevious}
                    disabled={currentIndex === 0}
                    className={`flex-row items-center px-4 py-3 rounded-xl ${currentIndex === 0 ? 'opacity-50' : ''}`}
                >
                    <ChevronLeft size={24} color={colors.secondary} />
                    <Text className="text-gray-600 font-bold ml-1">Prev</Text>
                </TouchableOpacity>

                <Text className="text-gray-500 font-medium">
                    {currentIndex + 1} / {questions.length}
                </Text>

                <TouchableOpacity
                    onPress={handleNext}
                    disabled={currentIndex === questions.length - 1}
                    className={`flex-row items-center px-4 py-3 rounded-xl ${currentIndex === questions.length - 1 ? 'opacity-50' : ''}`}
                >
                    <Text className="text-gray-600 font-bold mr-1">Next</Text>
                    <ChevronRight size={24} color={colors.secondary} />
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
};

export default QuizExplanationScreen;
