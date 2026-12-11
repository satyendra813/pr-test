import api from './api';

export const getQuizzes = async () => {
    const response = await api.get('/content/quizzes');
    return response.data;
};

export const getQuiz = async (id) => {
    const response = await api.get(`/content/quizzes/${id}`);
    return response.data;
};

export const deleteQuiz = async (id) => {
    const response = await api.delete(`/content/quizzes/${id}`);
    return response.data;
};

export const generateQuiz = async (data) => {
    const response = await api.post('/content/quizzes/generate', data);
    return response.data;
};

export const startQuiz = async (id, sessionId = null) => {
    const data = sessionId ? { sessionId } : {};
    const response = await api.post(`/content/quizzes/${id}/start`, data);
    return response.data;
};

export const submitQuiz = async (id, answers, sessionId = null) => {
    const data = { answers };
    if (sessionId) {
        data.sessionId = sessionId;
    }
    const response = await api.post(`/content/quizzes/${id}/submit`, data);
    return response.data;
};

export const getQuizHistory = async () => {
    const response = await api.get('/content/quizzes/sessions/history');
    return response.data;
};
