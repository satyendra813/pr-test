import api from './api';

export const getDecks = async () => {
    const response = await api.get('/content/flashcards/decks');
    return response.data;
};

export const getDeck = async (id) => {
    const response = await api.get(`/content/flashcards/decks/${id}`);
    return response.data;
};

export const createDeck = async (data) => {
    const response = await api.post('/content/flashcards/decks', data);
    return response.data;
};

export const deleteDeck = async (id) => {
    const response = await api.delete(`/content/flashcards/decks/${id}`);
    return response.data;
};

export const generateFlashcards = async (data) => {
    const response = await api.post('/content/flashcards/generate', data);
    return response.data;
};

export const getFlashcards = async (deckId) => {
    const response = await api.get(`/content/flashcards/decks/${deckId}/cards`);
    return response.data;
};

export const getAllFlashcards = async () => {
    const response = await api.get('/content/flashcards');
    return response.data;
};

export const createFlashcard = async (deckId, data) => {
    const response = await api.post(`/content/flashcards/decks/${deckId}/cards`, data);
    return response.data;
};

export const updateFlashcard = async (cardId, data) => {
    const response = await api.put(`/content/flashcards/cards/${cardId}`, data);
    return response.data;
};

export const deleteFlashcard = async (cardId) => {
    const response = await api.delete(`/content/flashcards/cards/${cardId}`);
    return response.data;
};

export const reviewCard = async (cardId, isCorrect) => {
    const response = await api.post(`/content/flashcards/cards/${cardId}/review`, { isCorrect });
    return response.data;
};
