import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Sparkles } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { generateQuiz } from '../../services/quizService';
import { getNotes } from '../../services/notesService';
import CustomInput from '../../components/common/CustomInput';
import CustomButton from '../../components/common/CustomButton';
import { Picker } from '@react-native-picker/picker';

const GenerateQuizScreen = ({ navigation }) => {
    const [notes, setNotes] = useState([]);
    const [selectedNoteId, setSelectedNoteId] = useState('');
    const [customPrompt, setCustomPrompt] = useState('');
    const [quizType, setQuizType] = useState('multiple_choice');
    const [numberOfQuestions, setNumberOfQuestions] = useState('10');
    const [timeLimit, setTimeLimit] = useState('15');
    const [loading, setLoading] = useState(false);
    const [fetchingNotes, setFetchingNotes] = useState(true);

    useEffect(() => {
        fetchNotes();
    }, []);

    const fetchNotes = async () => {
        try {
            const data = await getNotes({});
            setNotes(data);
            if (data.length > 0) {
                setSelectedNoteId(data[0]._id);
            }
        } catch (error) {
            console.error('Error fetching notes:', error);
        } finally {
            setFetchingNotes(false);
        }
    };

    const handleGenerate = async () => {
        setLoading(true);
        try {
            const quiz = await generateQuiz({
                noteId: selectedNoteId,
                customPrompt: customPrompt,
                quizType,
                numberOfQuestions: parseInt(numberOfQuestions) || 10,
                timeLimit: parseInt(timeLimit) || 15,
            });
            Alert.alert('Success', 'Quiz generated successfully!');
            navigation.replace('QuizTake', { quizId: quiz._id });
        } catch (error) {
            console.error('Error generating quiz:', error);
            Alert.alert('Error', 'Failed to generate quiz');
        } finally {
            setLoading(false);
        }
    };

    return (
        <SafeAreaView className="flex-1 bg-white">
            <View className="flex-row items-center p-4 border-b border-gray-100">
                <TouchableOpacity onPress={() => navigation.goBack()} className="p-2">
                    <ArrowLeft size={24} color={colors.secondary} />
                </TouchableOpacity>
                <Text className="text-lg font-bold text-gray-900 ml-2">Generate Quiz</Text>
            </View>

            <ScrollView className="flex-1 p-6">
                <View className="items-center mb-8">
                    <View className="bg-purple-100 p-4 rounded-full mb-4">
                        <Sparkles size={32} color={colors.primary} />
                    </View>
                    <Text className="text-2xl font-bold text-center text-gray-900">AI Quiz Generator</Text>
                    <Text className="text-gray-500 text-center mt-2">
                        Select a note or enter a topic to automatically generate a quiz.
                    </Text>
                </View>

                <Text className="text-gray-700 mb-2 font-medium">Select Source Note</Text>
                <View className="border border-gray-200 rounded-xl mb-6 bg-gray-50">
                    {fetchingNotes ? (
                        <ActivityIndicator className="p-4" color={colors.primary} />
                    ) : (
                        <Picker
                            selectedValue={selectedNoteId}
                            onValueChange={(itemValue) => setSelectedNoteId(itemValue)}
                        >
                            <Picker.Item label="Select a note..." value="" />
                            {notes.map((note) => (
                                <Picker.Item key={note._id} label={note.title} value={note._id} />
                            ))}
                        </Picker>
                    )}
                </View>

                <Text className="text-gray-700 mb-2 font-medium">Or Enter Custom Topic</Text>
                <CustomInput
                    placeholder="e.g., Quantum Physics basics"
                    value={customPrompt}
                    onChangeText={setCustomPrompt}
                    className="mb-6"
                />

                <Text className="text-gray-700 mb-2 font-medium">Quiz Type</Text>
                <View className="border border-gray-200 rounded-xl mb-6 bg-gray-50">
                    <Picker
                        selectedValue={quizType}
                        onValueChange={(itemValue) => setQuizType(itemValue)}
                    >
                        <Picker.Item label="Multiple Choice" value="multiple_choice" />
                        <Picker.Item label="True/False" value="true_false" />
                        <Picker.Item label="Fill in the Blank" value="fill_blank" />
                        <Picker.Item label="Mixed" value="mixed" />
                    </Picker>
                </View>

                <View className="flex-row mb-6 space-x-2">
                    <View className="flex-1">
                        <Text className="text-gray-700 mb-2 font-medium">Questions</Text>
                        <TextInput
                            className="border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 text-gray-900"
                            keyboardType="numeric"
                            value={numberOfQuestions}
                            onChangeText={setNumberOfQuestions}
                            placeholder="10"
                        />
                    </View>
                    <View className="flex-1">
                        <Text className="text-gray-700 mb-2 font-medium">Time (min)</Text>
                        <TextInput
                            className="border border-gray-200 rounded-xl px-4 py-3 bg-gray-50 text-gray-900"
                            keyboardType="numeric"
                            value={timeLimit}
                            onChangeText={setTimeLimit}
                            placeholder="15"
                        />
                    </View>
                </View>

                <CustomButton
                    title="Generate Quiz"
                    onPress={handleGenerate}
                    loading={loading}
                    icon={<Sparkles size={20} color="white" />}
                />
            </ScrollView>
        </SafeAreaView>
    );
};

export default GenerateQuizScreen;
