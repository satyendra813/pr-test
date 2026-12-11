import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Check, Plus } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { createFlashcard, updateFlashcard } from '../../services/flashcardsService';
import CustomInput from '../../components/common/CustomInput';

const AddCardScreen = ({ route, navigation }) => {
    const { deckId, card } = route.params;
    const [front, setFront] = useState(card ? card.front : '');
    const [back, setBack] = useState(card ? card.back : '');
    const [loading, setLoading] = useState(false);
    const isEditing = !!card;

    const handleSave = async () => {
        if (!front.trim() || !back.trim()) {
            Alert.alert('Error', 'Both front and back are required');
            return;
        }

        setLoading(true);
        try {
            if (isEditing) {
                await updateFlashcard(card._id, { front, back });
                Alert.alert('Success', 'Card updated successfully', [
                    { text: 'OK', onPress: () => navigation.goBack() }
                ]);
            } else {
                await createFlashcard(deckId, { front, back });
                Alert.alert('Success', 'Card added successfully', [
                    {
                        text: 'Add Another',
                        onPress: () => {
                            setFront('');
                            setBack('');
                        },
                    },
                    {
                        text: 'Done',
                        onPress: () => navigation.goBack(),
                    },
                ]);
            }
        } catch (error) {
            console.error('Error saving card:', error);
            Alert.alert('Error', isEditing ? 'Failed to update card' : 'Failed to add card');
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
                <Text className="text-lg font-bold text-gray-900">{isEditing ? 'Edit Flashcard' : 'Add Flashcard'}</Text>
                <TouchableOpacity onPress={handleSave} className="p-2" disabled={loading}>
                    {loading ? (
                        <ActivityIndicator size={24} color={colors.primary} />
                    ) : (
                        <Check size={24} color={colors.primary} />
                    )}
                </TouchableOpacity>
            </View>

            <ScrollView className="flex-1 p-6">
                <Text className="text-gray-700 mb-2 font-medium">Front Side</Text>
                <CustomInput
                    placeholder="e.g., Mitochondria"
                    value={front}
                    onChangeText={setFront}
                    className="mb-6"
                    multiline
                    numberOfLines={3}
                />

                <Text className="text-gray-700 mb-2 font-medium">Back Side</Text>
                <CustomInput
                    placeholder="e.g., Powerhouse of the cell"
                    value={back}
                    onChangeText={setBack}
                    className="mb-6"
                    multiline
                    numberOfLines={3}
                />
            </ScrollView>
        </SafeAreaView>
    );
};

export default AddCardScreen;
