import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, TextInput, RefreshControl, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, Plus, Filter, FileText, Upload, LayoutGrid, List } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { getNotes, uploadNotes } from '../../services/notesService';
import { useFocusEffect } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';

const stripMarkdown = (text) => {
    if (!text) return '';
    return text
        .replace(/#{1,6}\s/g, '') // Headers
        .replace(/\*\*/g, '') // Bold
        .replace(/\*•/g, '') // Bullet definitions
        .replace(/^[-*]\s/gm, '') // List items
        .replace(/^\d+\.\s/gm, '') // Numbered lists
        .replace(/\n/g, ' ') // Newlines to spaces
        .trim();
};

const NoteCard = ({ note, onPress, viewMode }) => (
    <TouchableOpacity
        onPress={onPress}
        className={`bg-white p-4 rounded-xl shadow-sm border border-gray-100 mb-3 ${viewMode === 'grid' ? 'flex-1 m-1' : ''}`}
    >
        <View className="flex-row justify-between items-start mb-2">
            <View className="flex-1 mr-2">
                <Text className="text-lg font-bold text-gray-900 numberOfLines={1}">{note.title}</Text>
                <Text className="text-xs text-gray-500 mt-1">{new Date(note.createdAt).toLocaleDateString()}</Text>
            </View>
            {viewMode === 'list' && (
                <View className="bg-blue-50 px-2 py-1 rounded-md">
                    <Text className="text-xs text-primary font-medium">{note.folder || 'General'}</Text>
                </View>
            )}
        </View>
        <Text className="text-gray-600" numberOfLines={viewMode === 'grid' ? 4 : 2}>
            {stripMarkdown(note.content || note.englishNoteContent || note.hindiNoteContent || '').substring(0, 100)}
        </Text>
        {viewMode === 'list' && note.tags && note.tags.length > 0 && (
            <View className="flex-row flex-wrap mt-3">
                {note.tags.slice(0, 3).map((tag, index) => (
                    <View key={index} className="bg-gray-100 px-2 py-1 rounded-md mr-2 mb-1">
                        <Text className="text-xs text-gray-600">#{tag}</Text>
                    </View>
                ))}
            </View>
        )}
    </TouchableOpacity>
);

const NotesListScreen = ({ navigation }) => {
    const [notes, setNotes] = useState([]);
    const [filteredNotes, setFilteredNotes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedFolder, setSelectedFolder] = useState('All');
    const [viewMode, setViewMode] = useState('list'); // 'list' or 'grid'
    const [folders, setFolders] = useState(['All', 'General', 'Study', 'Work', 'Personal']);

    const [uploadProgress, setUploadProgress] = useState(0);

    const fetchNotes = async () => {
        try {
            const data = await getNotes({});
            setNotes(data);
            setFilteredNotes(data);

            // Extract unique folders
            const uniqueFolders = ['All', ...new Set(data.map(note => note.folder || 'General'))];
            setFolders(uniqueFolders);
        } catch (error) {
            console.error('Error fetching notes:', error);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => {
        filterNotes();
    }, [searchQuery, selectedFolder, notes]);

    const filterNotes = () => {
        let filtered = notes;

        if (selectedFolder !== 'All') {
            filtered = filtered.filter(note => (note.folder || 'General') === selectedFolder);
        }

        if (searchQuery) {
            const query = searchQuery.toLowerCase();
            filtered = filtered.filter(note =>
                note.title.toLowerCase().includes(query) ||
                (note.content && note.content.toLowerCase().includes(query)) ||
                (note.englishNoteContent && note.englishNoteContent.toLowerCase().includes(query)) ||
                (note.hindiNoteContent && note.hindiNoteContent.toLowerCase().includes(query)) ||
                (note.tags && note.tags.some(tag => tag.toLowerCase().includes(query)))
            );
        }

        setFilteredNotes(filtered);
    };

    useFocusEffect(
        useCallback(() => {
            fetchNotes();
        }, [])
    );

    const onRefresh = () => {
        setRefreshing(true);
        fetchNotes();
    };

    const handleUpload = async () => {
        try {
            const result = await DocumentPicker.getDocumentAsync({
                type: ['application/pdf', 'audio/*', 'image/*'],
                multiple: true,
                copyToCacheDirectory: true,
            });

            if (result.canceled) return;

            setLoading(true);
            setUploadProgress(0);
            const formData = new FormData();

            const assets = result.assets || [result];
            assets.forEach((file, index) => {
                formData.append('files', {
                    uri: file.uri,
                    name: file.name,
                    type: file.mimeType || 'application/octet-stream',
                });
            });

            await uploadNotes(formData, (progress) => {
                setUploadProgress(progress);
            });
            Alert.alert('Success', 'Files uploaded and notes created successfully');
            fetchNotes();
        } catch (error) {
            console.error('Error uploading files:', error);
            Alert.alert('Error', 'Failed to upload files');
        } finally {
            setLoading(false);
            setUploadProgress(0);
        }
    };

    return (
        <SafeAreaView className="flex-1 bg-gray-50">
            <View className="p-4 bg-white border-b border-gray-100">
                <View className="flex-row justify-between items-center mb-4">
                    <Text className="text-2xl font-bold text-gray-900">My Notes</Text>
                    <View className="flex-row space-x-2 items-center">
                        <TouchableOpacity
                            onPress={() => setViewMode(viewMode === 'list' ? 'grid' : 'list')}
                            className="bg-gray-100 p-2 rounded-full mr-2"
                        >
                            {viewMode === 'list' ? (
                                <LayoutGrid size={24} color={colors.secondary} />
                            ) : (
                                <List size={24} color={colors.secondary} />
                            )}
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={handleUpload}
                            className="bg-gray-100 p-2 rounded-full mr-2"
                        >
                            <Upload size={24} color={colors.primary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={() => navigation.navigate('CreateNote')}
                            className="bg-primary p-2 rounded-full"
                        >
                            <Plus size={24} color="white" />
                        </TouchableOpacity>
                    </View>
                </View>

                <View className="flex-row space-x-2 mb-4">
                    <View className="flex-1 flex-row items-center bg-gray-100 rounded-xl px-4 py-2">
                        <Search size={20} color={colors.secondary} />
                        <TextInput
                            className="flex-1 ml-2 text-gray-900"
                            placeholder="Search notes..."
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                        />
                    </View>
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-row">
                    {folders.map((folder) => (
                        <TouchableOpacity
                            key={folder}
                            onPress={() => setSelectedFolder(folder)}
                            className={`px-4 py-2 rounded-full mr-2 ${selectedFolder === folder ? 'bg-primary' : 'bg-gray-100'}`}
                        >
                            <Text className={`${selectedFolder === folder ? 'text-white' : 'text-gray-600'} font-medium`}>
                                {folder}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </ScrollView>
            </View>

            {loading && !refreshing ? (
                <View className="flex-1 justify-center items-center">
                    {uploadProgress > 0 ? (
                        <View className="items-center w-full px-10">
                            <Text className="text-primary font-bold mb-2">Uploading... {uploadProgress}%</Text>
                            <View className="w-full h-2 bg-gray-200 rounded-full overflow-hidden">
                                <View
                                    className="h-full bg-primary"
                                    style={{ width: `${uploadProgress}%` }}
                                />
                            </View>
                        </View>
                    ) : (
                        <ActivityIndicator size="large" color={colors.primary} />
                    )}
                </View>
            ) : (
                <FlatList
                    key={viewMode} // Force re-render when viewMode changes
                    data={filteredNotes}
                    keyExtractor={(item) => item._id}
                    numColumns={viewMode === 'grid' ? 2 : 1}
                    renderItem={({ item }) => (
                        <NoteCard
                            note={item}
                            viewMode={viewMode}
                            onPress={() => navigation.navigate('NoteDetail', { noteId: item._id })}
                        />
                    )}
                    contentContainerClassName="p-4"
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
                    ListEmptyComponent={
                        <View className="flex-1 justify-center items-center mt-20">
                            <FileText size={64} color={colors.secondary} opacity={0.5} />
                            <Text className="text-gray-500 mt-4 text-lg">No notes found</Text>
                            <Text className="text-gray-400 text-center mt-2 px-10">
                                Create a new note or upload a file to get started.
                            </Text>
                        </View>
                    }
                />
            )}
        </SafeAreaView>
    );
};

export default NotesListScreen;
