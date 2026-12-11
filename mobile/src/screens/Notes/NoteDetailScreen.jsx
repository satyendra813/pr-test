import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, TextInput, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Save, Trash2, Plus, X, Edit2, Globe, Folder, Tag, Calendar } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { getNote, updateNote, deleteNote } from '../../services/notesService';
import { Picker } from '@react-native-picker/picker';

const NoteDetailScreen = ({ route, navigation }) => {
    const { noteId } = route.params;
    const [note, setNote] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [isEditing, setIsEditing] = useState(false);

    // Edit State
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [folder, setFolder] = useState('General');
    const [tags, setTags] = useState([]);
    const [newTag, setNewTag] = useState('');
    const [editLanguage, setEditLanguage] = useState('english');

    // View State
    const [viewLanguage, setViewLanguage] = useState('english');

    useEffect(() => {
        fetchNote();
    }, [noteId]);

    const fetchNote = async () => {
        try {
            const data = await getNote(noteId);
            setNote(data);

            // Initialize Edit State
            setTitle(data.title);
            setFolder(data.folder || 'General');
            setTags(data.tags || []);
            const primaryLanguage = data.primaryLanguage || 'english';
            setEditLanguage(primaryLanguage);
            setViewLanguage(primaryLanguage);

            if (primaryLanguage === 'english') {
                setContent(data.englishNoteContent || data.content || '');
            } else {
                setContent(data.hindiNoteContent || data.content || '');
            }
        } catch (error) {
            console.error('Error fetching note:', error);
            Alert.alert('Error', 'Failed to load note');
            navigation.goBack();
        } finally {
            setLoading(false);
        }
    };

    const handleAddTag = () => {
        if (newTag.trim()) {
            setTags([...tags, newTag.trim()]);
            setNewTag('');
        }
    };

    const handleRemoveTag = (index) => {
        setTags(tags.filter((_, i) => i !== index));
    };

    const handleSave = async () => {
        if (!title.trim()) {
            Alert.alert('Error', 'Title cannot be empty');
            return;
        }

        setSaving(true);
        try {
            const updateData = {
                title,
                folder,
                tags,
                primaryLanguage: editLanguage,
            };

            if (editLanguage === 'english') {
                updateData.englishNoteContent = content;
            } else {
                updateData.hindiNoteContent = content;
            }

            const response = await updateNote(noteId, updateData);
            setNote(response.note);
            setIsEditing(false);
            Alert.alert('Success', 'Note updated successfully');
        } catch (error) {
            console.error('Error updating note:', error);
            Alert.alert('Error', 'Failed to update note');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = () => {
        Alert.alert(
            'Delete Note',
            'Are you sure you want to delete this note?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await deleteNote(noteId);
                            navigation.goBack();
                        } catch (error) {
                            console.error('Error deleting note:', error);
                            Alert.alert('Error', 'Failed to delete note');
                        }
                    },
                },
            ]
        );
    };

    const toggleViewLanguage = () => {
        const newLang = viewLanguage === 'english' ? 'hindi' : 'english';
        setViewLanguage(newLang);
    };

    const getViewContent = () => {
        if (!note) return '';
        if (viewLanguage === 'english') {
            return note.englishNoteContent || note.content || '';
        } else {
            return note.hindiNoteContent || note.content || '';
        }
    };

    const renderInlineBoldText = (text) => {
        const parts = [];
        let lastIndex = 0;
        const regex = /\*\*(.+?)\*\*/g;
        let match;

        while ((match = regex.exec(text)) !== null) {
            if (match.index > lastIndex) {
                parts.push(<Text key={`text-${lastIndex}`} className="text-gray-800 text-base leading-7">{text.slice(lastIndex, match.index)}</Text>);
            }
            parts.push(
                <Text key={`bold-${match.index}`} className="text-primary font-bold text-base leading-7">
                    {match[1]}
                </Text>
            );
            lastIndex = match.index + match[0].length;
        }

        if (lastIndex < text.length) {
            parts.push(<Text key={`text-${lastIndex}`} className="text-gray-800 text-base leading-7">{text.slice(lastIndex)}</Text>);
        }

        return parts.length ? parts : [<Text key="text-full" className="text-gray-800 text-base leading-7">{text}</Text>];
    };

    const renderNoteContent = (text) => {
        if (!text) return <Text className="text-gray-500 italic">No content available</Text>;

        const lines = text.split(/\r?\n/);
        return lines.map((line, idx) => {
            const trimmed = line.trim();

            if (!trimmed) {
                return <View key={idx} className="h-4" />;
            }

            // Headers
            if (/^#{1,6}\s/.test(trimmed)) {
                const headerMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
                if (headerMatch) {
                    const [, hashes, headerText] = headerMatch;
                    const level = hashes.length;

                    let sizeClass = "text-base";
                    if (level === 1) sizeClass = "text-3xl mt-6 mb-4";
                    else if (level === 2) sizeClass = "text-2xl mt-5 mb-3";
                    else if (level === 3) sizeClass = "text-xl mt-4 mb-2";
                    else if (level === 4) sizeClass = "text-lg mt-3 mb-2";

                    return (
                        <Text key={idx} className={`${sizeClass} font-bold text-gray-800`}>
                            {headerText}
                        </Text>
                    );
                }
            }

            // Block Bold (**text**)
            if (/^\*\*.*\*\*$/.test(trimmed)) {
                const content = trimmed.replace(/^\*\*/, "").replace(/\*\*$/, "");
                return (
                    <View key={idx} className="bg-purple-50 p-4 rounded-xl my-3 border-l-4 border-primary shadow-sm">
                        <Text className="font-bold text-primary text-base">{content}</Text>
                    </View>
                );
            }

            // Bullet Definition (**• Term: Definition)
            if (/^\*\*•/.test(trimmed)) {
                const bulletContent = trimmed.replace(/^\*\*•/, "").replace(/\*\*$/, "").trim();
                const colonIndex = bulletContent.indexOf(":");

                if (colonIndex > -1) {
                    const term = bulletContent.substring(0, colonIndex).trim();
                    const definition = bulletContent.substring(colonIndex + 1).trim();
                    return (
                        <View key={idx} className="bg-gray-50 p-3 rounded-lg mb-3 border-l-4 border-primary ml-4">
                            <View className="flex-row flex-wrap">
                                <Text className="font-bold text-primary text-base mr-1">• {term}:</Text>
                                <Text className="text-gray-800 text-base flex-1">{definition}</Text>
                            </View>
                        </View>
                    );
                } else {
                    return (
                        <View key={idx} className="flex-row mb-2 ml-4">
                            <Text className="text-primary font-bold text-lg mr-2">•</Text>
                            <Text className="text-primary font-bold text-base flex-1">{bulletContent}</Text>
                        </View>
                    );
                }
            }

            // Standard Bullet (- or *)
            if (/^[-*]\s/.test(trimmed)) {
                const bulletContent = trimmed.replace(/^[-*]\s/, "");
                return (
                    <View key={idx} className="flex-row mb-2 ml-4">
                        <Text className="text-primary font-bold text-lg mr-2">•</Text>
                        <Text className="text-gray-800 text-base flex-1 leading-7">
                            {renderInlineBoldText(bulletContent)}
                        </Text>
                    </View>
                );
            }

            // Numbered List
            if (/^\d+\.\s/.test(trimmed)) {
                const numberMatch = trimmed.match(/^(\d+)\.\s(.*)$/);
                if (numberMatch) {
                    const [, number, content] = numberMatch;
                    return (
                        <View key={idx} className="flex-row mb-2 ml-6">
                            <Text className="text-primary font-bold text-base mr-2 w-6">{number}.</Text>
                            <Text className="text-gray-800 text-base flex-1 leading-7">
                                {renderInlineBoldText(content)}
                            </Text>
                        </View>
                    );
                }
            }

            // Regular Paragraph with Inline Bold
            return (
                <Text key={idx} className="mb-2 text-gray-800 text-base leading-7">
                    {renderInlineBoldText(trimmed)}
                </Text>
            );
        });
    };

    if (loading) {
        return (
            <View className="flex-1 justify-center items-center bg-white">
                <ActivityIndicator size="large" color={colors.primary} />
            </View>
        );
    }

    return (
        <SafeAreaView className="flex-1 bg-white">
            {/* Header */}
            <View className="flex-row justify-between items-center p-4 border-b border-gray-100">
                <TouchableOpacity onPress={() => isEditing ? setIsEditing(false) : navigation.goBack()} className="p-2">
                    <ArrowLeft size={24} color={colors.secondary} />
                </TouchableOpacity>

                <View className="flex-row space-x-2">
                    {!isEditing ? (
                        <>
                            {note?.primaryLanguage && (
                                <TouchableOpacity onPress={toggleViewLanguage} className="p-2 mr-2 bg-gray-100 rounded-full">
                                    <View className="flex-row items-center">
                                        <Globe size={20} color={colors.primary} />
                                        <Text className="ml-1 text-primary font-medium capitalize">{viewLanguage.substring(0, 2)}</Text>
                                    </View>
                                </TouchableOpacity>
                            )}
                            <TouchableOpacity onPress={() => setIsEditing(true)} className="p-2 bg-gray-100 rounded-full">
                                <Edit2 size={20} color={colors.primary} />
                            </TouchableOpacity>
                            <TouchableOpacity onPress={handleDelete} className="p-2 bg-red-50 rounded-full ml-2">
                                <Trash2 size={20} color={colors.danger} />
                            </TouchableOpacity>
                        </>
                    ) : (
                        <TouchableOpacity onPress={handleSave} className="p-2 bg-primary rounded-full" disabled={saving}>
                            {saving ? (
                                <ActivityIndicator size={20} color="white" />
                            ) : (
                                <Save size={20} color="white" />
                            )}
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            <ScrollView className="flex-1 p-4">
                {isEditing ? (
                    // EDIT MODE
                    <View>
                        <Text className="text-sm font-bold text-gray-500 mb-1">Title</Text>
                        <TextInput
                            className="text-xl font-bold text-gray-900 mb-4 border-b border-gray-200 pb-2"
                            placeholder="Note Title"
                            value={title}
                            onChangeText={setTitle}
                        />

                        <View className="flex-row mb-4 space-x-2">
                            <View className="flex-1">
                                <Text className="text-sm font-bold text-gray-500 mb-1">Folder</Text>
                                <View className="border border-gray-200 rounded-xl bg-gray-50">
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
                            </View>
                            <View className="flex-1">
                                <Text className="text-sm font-bold text-gray-500 mb-1">Language</Text>
                                <View className="border border-gray-200 rounded-xl bg-gray-50">
                                    <Picker
                                        selectedValue={editLanguage}
                                        onValueChange={(itemValue) => setEditLanguage(itemValue)}
                                        style={{ height: 50 }}
                                    >
                                        <Picker.Item label="English" value="english" />
                                        <Picker.Item label="Hindi" value="hindi" />
                                    </Picker>
                                </View>
                            </View>
                        </View>

                        <Text className="text-sm font-bold text-gray-500 mb-1">Tags</Text>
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

                        <Text className="text-sm font-bold text-gray-500 mb-1">Content ({editLanguage})</Text>
                        <TextInput
                            className="text-lg text-gray-800 leading-6 min-h-[300px] border border-gray-200 rounded-xl p-3 bg-gray-50"
                            placeholder="Start typing..."
                            value={content}
                            onChangeText={setContent}
                            multiline
                            textAlignVertical="top"
                        />
                    </View>
                ) : (
                    // VIEW MODE
                    <View>
                        <Text className="text-3xl font-bold text-gray-900 mb-4">{note.title}</Text>

                        <View className="flex-row flex-wrap mb-6">
                            <View className="flex-row items-center mr-4 mb-2">
                                <Folder size={16} color={colors.secondary} className="mr-1" />
                                <Text className="text-gray-600 bg-gray-100 px-2 py-1 rounded-md">{note.folder || 'General'}</Text>
                            </View>
                            <View className="flex-row items-center mr-4 mb-2">
                                <Calendar size={16} color={colors.secondary} className="mr-1" />
                                <Text className="text-gray-600">{new Date(note.updatedAt).toLocaleDateString()}</Text>
                            </View>
                            {note.tags && note.tags.map((tag, index) => (
                                <View key={index} className="flex-row items-center mr-2 mb-2 bg-blue-50 px-2 py-1 rounded-full">
                                    <Tag size={12} color={colors.primary} className="mr-1" />
                                    <Text className="text-primary text-xs">#{tag}</Text>
                                </View>
                            ))}
                        </View>

                        <View className="bg-gray-50 p-4 rounded-xl min-h-[300px]">
                            {renderNoteContent(getViewContent())}
                        </View>
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
};

export default NoteDetailScreen;
