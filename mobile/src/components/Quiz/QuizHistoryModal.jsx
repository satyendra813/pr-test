import React, { useEffect, useState } from 'react';
import { View, Text, Modal, TouchableOpacity, FlatList, ActivityIndicator } from 'react-native';
import { X, Clock, CheckCircle, Calendar } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { getQuizHistory } from '../../services/quizService';

const HistoryItem = ({ item }) => (
    <View className="bg-gray-50 p-4 rounded-xl mb-3 border border-gray-100">
        <View className="flex-row justify-between items-start mb-2">
            <Text className="text-base font-bold text-gray-900 flex-1 mr-2">{item.quizTitle}</Text>
            <View className="bg-white px-2 py-1 rounded border border-gray-100">
                <Text className="text-xs text-gray-500">{new Date(item.completedAt).toLocaleDateString()}</Text>
            </View>
        </View>

        <View className="flex-row items-center justify-between">
            <View className="flex-row items-center">
                <CheckCircle size={16} color={colors.success} />
                <Text className="text-success font-bold ml-1">{item.score}%</Text>
            </View>
            <View className="flex-row items-center">
                <Clock size={16} color={colors.secondary} />
                <Text className="text-gray-500 text-xs ml-1">
                    {item.timeTaken ? `${Math.round(item.timeTaken / 60)}m` : '-'}
                </Text>
            </View>
        </View>
    </View>
);

const QuizHistoryModal = ({ visible, onClose, quizId }) => {
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (visible) {
            fetchHistory();
        }
    }, [visible, quizId]);

    const fetchHistory = async () => {
        setLoading(true);
        try {
            const data = await getQuizHistory();
            if (quizId) {
                setHistory(data.filter(item => item.quizId === quizId));
            } else {
                setHistory(data);
            }
        } catch (error) {
            console.error('Error fetching history:', error);
        } finally {
            setLoading(false);
        }
    };

    return (
        <Modal
            visible={visible}
            animationType="slide"
            presentationStyle="pageSheet"
            onRequestClose={onClose}
        >
            <View className="flex-1 bg-white">
                <View className="p-4 border-b border-gray-100 flex-row justify-between items-center">
                    <Text className="text-xl font-bold text-gray-900">Quiz History</Text>
                    <TouchableOpacity onPress={onClose} className="p-2 bg-gray-100 rounded-full">
                        <X size={24} color={colors.secondary} />
                    </TouchableOpacity>
                </View>

                {loading ? (
                    <View className="flex-1 justify-center items-center">
                        <ActivityIndicator size="large" color={colors.primary} />
                    </View>
                ) : (
                    <FlatList
                        data={history}
                        keyExtractor={(item) => item._id || Math.random().toString()}
                        renderItem={({ item }) => <HistoryItem item={item} />}
                        contentContainerClassName="p-4"
                        ListEmptyComponent={
                            <View className="flex-1 justify-center items-center mt-20">
                                <Clock size={48} color={colors.secondary} opacity={0.5} />
                                <Text className="text-gray-500 mt-4">No history found</Text>
                            </View>
                        }
                    />
                )}
            </View>
        </Modal>
    );
};

export default QuizHistoryModal;
