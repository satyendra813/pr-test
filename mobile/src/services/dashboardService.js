import api from './api';

export const getDashboardStats = async () => {
    const response = await api.get('/content/stats');
    return response.data;
};

export const getRecentActivity = async () => {
    const response = await api.get('/content/stats/recent-activity');
    return response.data;
};

export const getPerformanceData = async () => {
    const response = await api.get('/content/stats/performance');
    return response.data;
};
