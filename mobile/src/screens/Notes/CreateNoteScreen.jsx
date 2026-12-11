import React, { useState } from 'react';
import { View, TextInput, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Check, Plus, X } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { createNote } from '../../services/notesService';
import { Picker } from '@react-native-picker/picker';

const CreateNoteScreen = ({ navigation }) => {
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [folder, setFolder] = useState('General');
    const [tags, setTags] = useState([]);
    const [newTag, setNewTag] = useState('');
    const [language, setLanguage] = useState('english');
    const [loading, setLoading] = useState(false);

    const handleAddTag = () => {
        if (newTag.trim()) {
            setTags([...tags, newTag.trim()]);
            setNewTag('');
        }
    };

    const handleRemoveTag = (index) => {
        setTags(tags.filter((_, i) => i !== index));
    };

    const handleCreate = async () => {
        if (!title.trim()) {
            Alert.alert('Error', 'Title cannot be empty');
            return;
        }

        if (!content.trim()) {
            Alert.alert('Error', 'Content cannot be empty');
            return;
        }

        setLoading(true);
        try {
            const createData = {
                title,
                folder,
                tags,
                primaryLanguage: language,
            };

            if (language === 'english') {
                createData.englishNoteContent = content;
            } else {
                createData.hindiNoteContent = content;
            }

            await createNote(createData);
            Alert.alert('Success', 'Note created successfully');
            navigation.goBack();
        } catch (error) {
            console.error('Error creating note:', error);
            Alert.alert('Error', 'Failed to create note');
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
                <Text className="text-lg font-bold text-gray-900">New Note</Text>
                <TouchableOpacity onPress={handleCreate} className="p-2" disabled={loading}>
                    {loading ? (
                        <ActivityIndicator size={24} color={colors.primary} />
                    ) : (
                        <Check size={24} color={colors.primary} />
                    )}
                </TouchableOpacity>
            </View>

            <ScrollView className="flex-1 p-4">
                <TextInput
                    className="text-2xl font-bold text-gray-900 mb-4"
                    placeholder="Title"
                    value={title}
                    onChangeText={setTitle}
                    autoFocus
                />

                <View className="flex-row mb-4 space-x-2">
                    <View className="flex-1 border border-gray-200 rounded-xl bg-gray-50">
                        <Picker
                            selectedValue={folder}
                            onValueChange={(itemValue) => setFolder(itemValue)}
                            style={{ height: 50 }}
                        >
                            <Picker.Item label="General" value="General" />
                            <Picker.Item label="Study" value="Study" />
                            <Picker.Item label="Work" value="Work" />
                            <Picker.Item label="Personal" value="Personal" />
                        </Picker>
                    </View>
                    <View className="flex-1 border border-gray-200 rounded-xl bg-gray-50">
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

                <View className="mb-4">
                    <View className="flex-row items-center mb-2">
                        <TextInput
                            className="flex-1 border border-gray-200 rounded-xl px-4 py-2 bg-gray-50 mr-2"
                            placeholder="Add a tag..."
                            value={newTag}
                            onChangeText={setNewTag}
                            onSubmitEditing={handleAddTag}
                        />
                        <TouchableOpacity onPress={handleAddTag} className="bg-primary p-2 rounded-xl">
                            <Plus size={24} color="white" />
                        </TouchableOpacity>
                    </View>
                    <View className="flex-row flex-wrap">
                        {tags.map((tag, index) => (
                            <TouchableOpacity
                                key={index}
                                onPress={() => handleRemoveTag(index)}
                                className="bg-blue-100 px-3 py-1 rounded-full mr-2 mb-2 flex-row items-center"
                            >
                                <Text className="text-primary mr-1">#{tag}</Text>
                                <X size={14} color={colors.primary} />
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>

                <TextInput
                    className="text-lg text-gray-700 leading-6 min-h-[300px]"
                    placeholder={`Start typing in ${language === 'english' ? 'English' : 'Hindi'}...`}
                    value={content}
                    onChangeText={setContent}
                    multiline
                    textAlignVertical="top"
                />
            </ScrollView>
        </SafeAreaView>
    );
};

export default CreateNoteScreen;
