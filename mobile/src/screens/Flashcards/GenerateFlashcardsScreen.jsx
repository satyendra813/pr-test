import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Sparkles } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { generateFlashcards } from '../../services/flashcardsService';
import { getNotes } from '../../services/notesService';
import CustomInput from '../../components/common/CustomInput';
import CustomButton from '../../components/common/CustomButton';
import { Picker } from '@react-native-picker/picker';



const GenerateFlashcardsScreen = ({ navigation }) => {
    const [notes, setNotes] = useState([]);
    const [source, setSource] = useState('note');
    const [selectedNoteId, setSelectedNoteId] = useState('');
    const [customPrompt, setCustomPrompt] = useState('');
    const [deckTitle, setDeckTitle] = useState('');
    const [numberOfCards, setNumberOfCards] = useState(0);
    const [difficulty, setDifficulty] = useState('medium');
    const [cardType, setCardType] = useState('basic');
    const [language, setLanguage] = useState('english');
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
        if (source === 'note' && !selectedNoteId) {
            Alert.alert('Error', 'Please select a note');
            return;
        }
        if (source === 'custom' && (!customPrompt.trim() || !deckTitle.trim())) {
            Alert.alert('Error', 'Please provide both deck title and custom prompt');
            return;
        }

        setLoading(true);
        try {
            const payload = {
                source,
                difficulty,
                cardType,
                language,
                numberOfCards,
            };

            if (source === 'note') {
                payload.sourceId = selectedNoteId;
            } else {
                payload.title = deckTitle;
                payload.customPrompt = customPrompt;
                // For custom, default to 10 if 0 is selected (Auto not supported for custom usually?)
                // Frontend logic: optionsToSend.numberOfCards = generateOptions.numberOfCards || 10;
                if (payload.numberOfCards === 0) payload.numberOfCards = 10;
            }

            await generateFlashcards(payload);
            Alert.alert('Success', 'Flashcards generated successfully!');
            navigation.goBack();
        } catch (error) {
            console.error('Error generating flashcards:', error);
            Alert.alert('Error', 'Failed to generate flashcards');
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
                <Text className="text-lg font-bold text-gray-900 ml-2">Generate with AI</Text>
            </View>

            <ScrollView className="flex-1 p-6">
                <View className="items-center mb-8">
                    <View className="bg-purple-100 p-4 rounded-full mb-4">
                        <Sparkles size={32} color={colors.primary} />
                    </View>
                    <Text className="text-2xl font-bold text-center text-gray-900">AI Flashcard Generator</Text>
                    <Text className="text-gray-500 text-center mt-2">
                        Automatically generate flashcards from your notes or any topic.
                    </Text>
                </View>

                {/* Source Selection */}
                <Text className="text-gray-700 mb-2 font-medium">Source Type</Text>
                <View className="border border-gray-200 rounded-xl mb-6 bg-gray-50">
                    <Picker
                        selectedValue={source}
                        onValueChange={(itemValue) => setSource(itemValue)}
                    >
                        <Picker.Item label="From Note" value="note" />
                        <Picker.Item label="Custom Topic" value="custom" />
                    </Picker>
                </View>

                {source === 'note' ? (
                    <>
                        <Text className="text-gray-700 mb-2 font-medium">Select Note</Text>
                        <View className="border border-gray-200 rounded-xl mb-6 bg-gray-50">
                            {fetchingNotes ? (
                                <ActivityIndicator className="p-4" color={colors.primary} />
                            ) : (
                                <Picker
                                    selectedValue={selectedNoteId}
                                    onValueChange={(itemValue) => {
                                        setSelectedNoteId(itemValue);
                                        // Auto-select language based on note if possible (omitted for simplicity)
                                    }}
                                >
                                    <Picker.Item label="Select a note..." value="" />
                                    {notes.map((note) => (
                                        <Picker.Item key={note._id} label={note.title} value={note._id} />
                                    ))}
                                </Picker>
                            )}
                        </View>
                    </>
                ) : (
                    <>
                        <CustomInput
                            label="Deck Title"
                            placeholder="e.g., World War II"
                            value={deckTitle}
                            onChangeText={setDeckTitle}
                            className="mb-4"
                        />
                        <CustomInput
                            label="Custom Requirements"
                            placeholder="Describe your requirements (e.g., 'Key dates and events of WWII')"
                            value={customPrompt}
                            onChangeText={setCustomPrompt}
                            className="mb-6"
                            multiline
                            numberOfLines={3}
                        />
                    </>
                )}

                {/* Number of Cards */}
                <Text className="text-gray-700 mb-2 font-medium">Number of Cards</Text>
                <View className="border border-gray-200 rounded-xl mb-6 bg-gray-50">
                    <Picker
                        selectedValue={numberOfCards}
                        onValueChange={(itemValue) => setNumberOfCards(itemValue)}
                    >
                        <Picker.Item label="Auto-generate" value={0} />
                        <Picker.Item label="5 cards" value={5} />
                        <Picker.Item label="10 cards" value={10} />
                        <Picker.Item label="15 cards" value={15} />
                        <Picker.Item label="20 cards" value={20} />
                        <Picker.Item label="30 cards" value={30} />
                        <Picker.Item label="40 cards" value={40} />
                        <Picker.Item label="50 cards" value={50} />
                    </Picker>
                </View>

                <View className="flex-row mb-6 space-x-2">
                    <View className="flex-1">
                        <Text className="text-gray-700 mb-2 font-medium">Difficulty</Text>
                        <View className="border border-gray-200 rounded-xl bg-gray-50">
                            <Picker
                                selectedValue={difficulty}
                                onValueChange={(itemValue) => setDifficulty(itemValue)}
                                style={{ height: 50 }}
                            >
                                <Picker.Item label="Easy" value="easy" />
                                <Picker.Item label="Medium" value="medium" />
                                <Picker.Item label="Hard" value="hard" />
                            </Picker>
                        </View>
                    </View>
                    <View className="flex-1">
                        <Text className="text-gray-700 mb-2 font-medium">Language</Text>
                        <View className="border border-gray-200 rounded-xl bg-gray-50">
                            <Picker
                                selectedValue={language}
                                onValueChange={(itemValue) => setLanguage(itemValue)}
                                style={{ height: 50 }}
                            >
                                <Picker.Item label="English" value="english" />
                                <Picker.Item label="Hindi" value="hindi" />
                            </Picker>
                        </View>
                    </View>
                </View>

                <Text className="text-gray-700 mb-2 font-medium">Card Type</Text>
                <View className="border border-gray-200 rounded-xl mb-6 bg-gray-50">
                    <Picker
                        selectedValue={cardType}
                        onValueChange={(itemValue) => setCardType(itemValue)}
                    >
                        <Picker.Item label="Basic (Question/Answer)" value="basic" />
                        <Picker.Item label="Cloze (Fill in the blank)" value="cloze" />
                        <Picker.Item label="Multiple Choice" value="multiple_choice" />
                    </Picker>
                </View>

                <CustomButton
                    title="Generate Flashcards"
                    onPress={handleGenerate}
                    loading={loading}
                    icon={<Sparkles size={20} color="white" />}
                />
            </ScrollView>
        </SafeAreaView>
    );
};

export default GenerateFlashcardsScreen;
