import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

const dahilaClient = axios.create({
  baseURL: process.env.DAHILA_API_URL || 'https://api.dahila.com',
  headers: {
    'Authorization': `Bearer ${process.env.DAHILA_API_KEY}`,
    'Content-Type': 'application/json',
  },
});

// Interceptor for error handling
dahilaClient.interceptors.response.use(
  (response) => response,
  (error) => {
    console.error('Dahila API Error:', error.response?.data || error.message);
    return Promise.reject(error);
  }
);

export default dahilaClient;