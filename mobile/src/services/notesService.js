import api from './api';

export const getNotes = async (params) => {
    const response = await api.get('/content/notes', { params });
    return response.data.notes || [];
};

export const getNote = async (id) => {
    const response = await api.get(`/content/notes/${id}`);
    return response.data;
};

export const createNote = async (data) => {
    const response = await api.post('/content/notes/manual', data);
    return response.data;
};

export const updateNote = async (id, data) => {
    const response = await api.put(`/content/notes/${id}`, data);
    return response.data;
};

export const deleteNote = async (id) => {
    const response = await api.delete(`/content/notes/${id}`);
    return response.data;
};

export const uploadNotes = async (formData, onProgress) => {
    const response = await api.post('/content/notes/upload-multiple', formData, {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
        onUploadProgress: (progressEvent) => {
            if (onProgress) {
                const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
                onProgress(percentCompleted);
            }
        },
    });
    return response.data;
};
