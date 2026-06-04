import axios from 'axios';
import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

/**
 * 🔐 Dahila API Client with Complete Authentication
 * Supports both Header-based and Query Parameter authentication
 * Compatible with Dahila v2024 API
 */

// Validate Dahila configuration
function validateDahilaConfig() {
  const requiredEnvVars = [
    'DAHILA_API_URL',
    'DAHILA_API_KEY',
    'DAHILA_ACCOUNT_ID',
    'DAHILA_SECRET_KEY',
  ];

  const missing = requiredEnvVars.filter(env => !process.env[env]);
  
  if (missing.length > 0) {
    console.warn('⚠️ Missing Dahila configuration:', missing.join(', '));
  }

  return {
    apiUrl: process.env.DAHILA_API_URL || 'https://api.dahila.com',
    apiKey: process.env.DAHILA_API_KEY,
    accountId: process.env.DAHILA_ACCOUNT_ID,
    secretKey: process.env.DAHILA_SECRET_KEY,
    authMethod: process.env.DAHILA_AUTH_METHOD || 'header', // 'header' or 'query'
    sandbox: process.env.DAHILA_SANDBOX === 'true',
  };
}

const config = validateDahilaConfig();

/**
 * Create Dahila API Client
 */
const dahilaClient = axios.create({
  baseURL: config.apiUrl,
  timeout: 30000,
});

/**
 * Request Interceptor - Add Authentication Headers
 */
dahilaClient.interceptors.request.use(
  (requestConfig) => {
    const timestamp = Math.floor(Date.now() / 1000);
    const nonce = generateNonce();

    if (config.authMethod === 'header') {
      // ✅ Header-based Authentication (Recommended)
      const signature = generateSignature(
        requestConfig.method || 'GET',
        requestConfig.url || '',
        requestConfig.data || {},
        timestamp,
        nonce
      );

      requestConfig.headers = {
        ...requestConfig.headers,
        'Authorization': `Bearer ${config.apiKey}`,
        'X-Account-ID': config.accountId,
        'X-API-Version': '2024-01',
        'X-Timestamp': timestamp.toString(),
        'X-Nonce': nonce,
        'X-Signature': signature,
        'Content-Type': 'application/json',
        'User-Agent': 'SAAS-Platform/1.0',
      };

      // Add sandbox header if in sandbox mode
      if (config.sandbox) {
        requestConfig.headers['X-Sandbox-Mode'] = 'true';
      }
    } else {
      // Query Parameter Authentication (Fallback)
      const signature = generateSignature(
        requestConfig.method || 'GET',
        requestConfig.url || '',
        requestConfig.data || {},
        timestamp,
        nonce
      );

      requestConfig.params = {
        ...requestConfig.params,
        api_key: config.apiKey,
        account_id: config.accountId,
        timestamp: timestamp.toString(),
        nonce: nonce,
        signature: signature,
        sandbox: config.sandbox ? 'true' : 'false',
      };

      requestConfig.headers = {
        ...requestConfig.headers,
        'Content-Type': 'application/json',
        'User-Agent': 'SAAS-Platform/1.0',
      };
    }

    return requestConfig;
  },
  (error) => Promise.reject(error)
);

/**
 * Response Interceptor - Handle Dahila Responses
 */
dahilaClient.interceptors.response.use(
  (response) => {
    // Log successful responses
    console.log(`✅ Dahila API Success [${response.status}]:`, response.config.url);
    return response;
  },
  (error) => {
    const errorData = error.response?.data || {};
    const errorMessage = errorData.message || error.message;
    const errorCode = error.response?.status || 'UNKNOWN';

    console.error(`❌ Dahila API Error [${errorCode}]:`, errorMessage);

    // Handle specific Dahila error codes
    if (errorCode === 401) {
      console.error('🔐 Authentication Error: Invalid API Key or Account ID');
    } else if (errorCode === 403) {
      console.error('🚫 Permission Error: Access denied to this resource');
    } else if (errorCode === 404) {
      console.error('🔍 Not Found: Resource does not exist');
    } else if (errorCode === 429) {
      console.error('⏱️ Rate Limited: Too many requests');
    } else if (errorCode === 500) {
      console.error('💥 Server Error: Dahila server error');
    }

    return Promise.reject(error);
  }
);

/**
 * 🔐 Generate HMAC Signature
 * Required for request authentication
 */
function generateSignature(method, url, data, timestamp, nonce) {
  // Parse URL to get path
  const urlObj = new URL(url, config.apiUrl);
  const path = urlObj.pathname + urlObj.search;

  // Create signature string
  let signatureString = `${method}\n${path}\n${timestamp}\n${nonce}`;

  if (data && Object.keys(data).length > 0) {
    const dataString = typeof data === 'string' ? data : JSON.stringify(data);
    const dataHash = crypto.createHash('sha256').update(dataString).digest('hex');
    signatureString += `\n${dataHash}`;
  }

  // Sign with secret key
  const signature = crypto
    .createHmac('sha256', config.secretKey)
    .update(signatureString)
    .digest('hex');

  return signature;
}

/**
 * Generate Random Nonce
 */
function generateNonce() {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

/**
 * 🧪 Verify Dahila Connection
 */
export async function verifyDahilaConnection() {
  try {
    const response = await dahilaClient.get('/auth/verify', {
      headers: {
        'X-Test-Request': 'true',
      },
    });

    console.log('✅ Dahila Connection Verified');
    console.log('📊 Account ID:', config.accountId);
    console.log('🔐 Auth Method:', config.authMethod);
    console.log('🧪 Sandbox Mode:', config.sandbox);

    return {
      status: 'connected',
      accountId: config.accountId,
      authMethod: config.authMethod,
      sandbox: config.sandbox,
    };
  } catch (error) {
    console.error('❌ Dahila Connection Failed:', error.message);
    throw error;
  }
}

/**
 * 📋 Get Dahila Configuration Status
 */
export function getDahilaConfig() {
  return {
    apiUrl: config.apiUrl,
    accountId: config.accountId,
    authMethod: config.authMethod,
    sandbox: config.sandbox,
    configured: !!(config.apiKey && config.accountId && config.secretKey),
  };
}

export default dahilaClient;
