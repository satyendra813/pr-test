import React, { useState } from 'react';
import { View, TextInput, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Check } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { createDeck } from '../../services/flashcardsService';
import CustomInput from '../../components/common/CustomInput';

const CreateDeckScreen = ({ navigation }) => {
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [tags, setTags] = useState('');
    const [loading, setLoading] = useState(false);

    const handleCreate = async () => {
        if (!name.trim()) {
            Alert.alert('Error', 'Deck name cannot be empty');
            return;
        }

        setLoading(true);
        try {
            const tagsArray = tags.split(',').map(tag => tag.trim()).filter(tag => tag.length > 0);
            await createDeck({ name, description, tags: tagsArray });
            Alert.alert('Success', 'Deck created successfully');
            navigation.goBack();
        } catch (error) {
            console.error('Error creating deck:', error);
            Alert.alert('Error', 'Failed to create deck');
        } finally {
            setLoading(false);
        }
    };

    return (
        <SafeAreaView className="flex-1 bg-white">
            <View className="flex-row justify-between items-center p-4 border-b border-gray-100">
                <TouchableOpacity onPress={() => navigation.goBack()} className="p-2">
                    <ArrowLeft size={24} color={colors.secondary} />
                </TouchableOpacity>
                <Text className="text-lg font-bold text-gray-900">New Deck</Text>
                <TouchableOpacity onPress={handleCreate} className="p-2" disabled={loading}>
                    {loading ? (
                        <ActivityIndicator size={24} color={colors.primary} />
                    ) : (
                        <Check size={24} color={colors.primary} />
                    )}
                </TouchableOpacity>
            </View>

            <ScrollView className="flex-1 p-6">
                <CustomInput
                    label="Deck Name"
                    placeholder="e.g., Biology Chapter 1"
                    value={name}
                    onChangeText={setName}
                    autoFocus
                />

                <Text className="text-gray-700 mb-1 font-medium">Description (Optional)</Text>
                <TextInput
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-4 text-gray-800 min-h-[100px] mb-4"
                    placeholder="What is this deck about?"
                    value={description}
                    onChangeText={setDescription}
                    multiline
                    textAlignVertical="top"
                />

                <CustomInput
                    label="Tags (Optional)"
                    placeholder="e.g., science, biology, chapter 1"
                    value={tags}
                    onChangeText={setTags}
                />
            </ScrollView>
        </SafeAreaView>
    );
};

export default CreateDeckScreen;
