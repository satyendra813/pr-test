import axios from 'axios';

// Create axios instance with default config
const api = axios.create({
    baseURL: process.env.NEXT_PUBLIC_BACKEND_URL,
    headers: {
        'Content-Type': 'application/json'
    }
});

// Add request interceptor to add auth token
api.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem('token');
        if (token) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

// Add response interceptor to handle errors
api.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response?.status === 401) {
            // Clear token and redirect to login if unauthorized
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            window.location.href = '/login';
        }
        return Promise.reject(error);
    }
);

// Auth API calls
export const authApi = {
    login: (credentials) => api.post('/api/auth/login', credentials),
    register: (userData) => api.post('/api/auth/register', userData),
    deleteAccount: (data) => api.post('/api/auth/delete-account', data),
    getProfile: () => api.get('/api/auth/me'),
    updateProfile: (data) => api.put('/api/auth/me', data, {
        headers: {
            'Content-Type': 'multipart/form-data'
        }
    }),
    verifyResetToken: (token) => api.get(`/api/auth/verify-reset-token/${token}`),
    resetPassword: (data) => api.post(`/api/auth/reset-password`, data),
    verifyEmail: (token) => api.get(`/api/auth/verify-email/${token}`),
    verifyPassword: (password) => api.post(`/api/auth/verify-password`, password),
    forgotPassword: (email) => api.post('/api/auth/forgot-password', { email }),
    changePassword: (data) => api.put('/api/auth/change-password', data)
};

// Stories API calls
export const storiesApi = {
    getAll: () => api.get('/api/posts/stories'),
    getFeaturedStories: () => api.get('/api/posts/stories/featured'),
    getById: (id) => api.get(`/api/posts/stories/${id}`),
    create: (data) => api.post('/api/posts/stories', data),
    update: (id, data) => api.put(`/api/posts/stories/${id}`, data),
    publish: (id) => api.get(`/api/posts/stories/${id}/publish`),
    delete: (id) => api.delete(`/api/posts/stories/${id}`),
    getUserStories: () => api.get('/api/posts/stories/user/stories'),
    getForEdit: (id) => api.get(`/api/posts/stories/${id}/edit`),
    saveDraft: (data) => api.post('/api/posts/stories/draft', data),
    toggleLike: (storyId) => api.post(`/api/posts/stories/${storyId}/like`)
};

// Tags API calls
export const tagsApi = {
    getAll: () => api.get('/api/posts/tags'),
    getPopular: () => api.get('/api/posts/tags/popular')
};

export const commentsApi = {
    getByStoryId: (storyId) => api.get(`/api/posts/comments/story/${storyId}`),

    add: (data) => api.post(`/api/posts/comments`, data),

    toggleLike: (commentId) => api.post(`/api/posts/comments/${commentId}/like`),

    delete: (commentId) => api.delete(`/api/posts/comments/${commentId}`)
};

export default api;