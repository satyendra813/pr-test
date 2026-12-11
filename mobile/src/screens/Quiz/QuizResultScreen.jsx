import React from 'react';
import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheckCircle, XCircle, Home, RotateCcw, BookOpen } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import CustomButton from '../../components/common/CustomButton';

const QuizResultScreen = ({ route, navigation }) => {
    const { result } = route.params;
    const { score, totalQuestions, correctAnswers, questions } = result;

    const percentage = Math.round((correctAnswers / totalQuestions) * 100);
    let message = '';
    let color = '';

    if (percentage >= 80) {
        message = 'Excellent!';
        color = 'text-success';
    } else if (percentage >= 60) {
        message = 'Good Job!';
        color = 'text-primary';
    } else {
        message = 'Keep Practicing!';
        color = 'text-warning';
    }

    return (
        <SafeAreaView className="flex-1 bg-white">
            <ScrollView className="flex-1 p-6">
                <View className="items-center mb-8">
                    <Text className={`text-4xl font-bold ${color} mb-2`}>{percentage}%</Text>
                    <Text className="text-2xl font-bold text-gray-900">{message}</Text>
                    <Text className="text-gray-500 mt-2">
                        You answered {correctAnswers} out of {totalQuestions} questions correctly.
                    </Text>
                </View>

                <TouchableOpacity
                    onPress={() => navigation.navigate('QuizExplanation', { questions })}
                    className="bg-blue-50 p-4 rounded-xl flex-row justify-center items-center mb-6 border border-blue-100"
                >
                    <BookOpen size={20} color={colors.primary} />
                    <Text className="ml-2 font-bold text-primary">View Detailed Explanations</Text>
                </TouchableOpacity>

                <Text className="text-xl font-bold text-gray-900 mb-4">Review Answers</Text>
                {questions && questions.map((q, index) => (
                    <View key={index} className="mb-6 p-4 bg-gray-50 rounded-xl border border-gray-100">
                        <Text className="text-lg font-bold text-gray-900 mb-2">
                            {index + 1}. {q.text}
                        </Text>
                        <View className="flex-row items-center mb-1">
                            <Text className="text-gray-600 font-medium mr-2">Your Answer:</Text>
                            {q.isCorrect ? (
                                <CheckCircle size={16} color={colors.success} />
                            ) : (
                                <XCircle size={16} color={colors.danger} />
                            )}
                            <Text className={`ml-1 ${q.isCorrect ? 'text-success' : 'text-danger'}`}>
                                {q.userAnswer}
                            </Text>
                        </View>
                        {!q.isCorrect && (
                            <View className="flex-row items-center">
                                <Text className="text-gray-600 font-medium mr-2">Correct Answer:</Text>
                                <CheckCircle size={16} color={colors.success} />
                                <Text className="ml-1 text-success">{q.correctAnswer}</Text>
                            </View>
                        )}
                    </View>
                ))}
            </ScrollView>

            <View className="p-4 border-t border-gray-100 flex-row space-x-4">
                <TouchableOpacity
                    onPress={() => navigation.navigate('QuizList')}
                    className="flex-1 bg-gray-100 p-4 rounded-xl flex-row justify-center items-center"
                >
                    <Home size={20} color={colors.secondary} />
                    <Text className="ml-2 font-bold text-gray-700">Home</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    onPress={() => navigation.navigate('GenerateQuiz')}
                    className="flex-1 bg-primary p-4 rounded-xl flex-row justify-center items-center"
                >
                    <RotateCcw size={20} color="white" />
                    <Text className="ml-2 font-bold text-white">New Quiz</Text>
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
};

export default QuizResultScreen;
