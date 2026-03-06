/**
 * Validation utilities for Lambda function inputs
 * Implements security requirement 11.4: Validate all path parameters and query strings
 */

/**
 * Validates a UUID v4 format
 * @param {string} value - The value to validate
 * @returns {boolean} - True if valid UUID v4
 */
function isValidUUID(value) {
  if (!value || typeof value !== 'string') {
    return false;
  }
  
  // UUID v4 regex pattern
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(value);
}

/**
 * Validates a path parameter (postId or commentId)
 * @param {string} value - The value to validate
 * @param {string} paramName - The parameter name for error messages
 * @returns {Object} - { valid: boolean, error: string | null }
 */
function validatePathParameter(value, paramName = 'parameter') {
  if (!value) {
    return {
      valid: false,
      error: `Missing ${paramName}`
    };
  }
  
  if (typeof value !== 'string') {
    return {
      valid: false,
      error: `Invalid ${paramName} format`
    };
  }
  
  // Check for path traversal attempts
  if (value.includes('..') || value.includes('/') || value.includes('\\')) {
    return {
      valid: false,
      error: `Invalid ${paramName} format`
    };
  }
  
  // Validate UUID format
  if (!isValidUUID(value)) {
    return {
      valid: false,
      error: `Invalid ${paramName} format`
    };
  }
  
  return { valid: true, error: null };
}

/**
 * Validates and sanitizes a limit query parameter
 * @param {string | number} value - The limit value
 * @param {number} defaultValue - Default value if not provided
 * @param {number} maxValue - Maximum allowed value
 * @returns {number} - Validated and bounded limit value
 */
function validateLimit(value, defaultValue = 20, maxValue = 100) {
  if (!value) {
    return defaultValue;
  }
  
  const parsed = parseInt(value, 10);
  
  // Return default if not a valid number
  if (isNaN(parsed) || parsed < 1) {
    return defaultValue;
  }
  
  // Enforce maximum
  return Math.min(parsed, maxValue);
}

/**
 * Validates and sanitizes a nextToken query parameter
 * @param {string} value - The nextToken value
 * @returns {Object | null} - Parsed token object or null if invalid
 */
function validateNextToken(value) {
  if (!value || typeof value !== 'string') {
    return null;
  }
  
  try {
    // Decode and parse the token
    const decodedToken = decodeURIComponent(value);
    const parsed = JSON.parse(decodedToken);
    
    // Verify it's an object with expected structure
    if (typeof parsed !== 'object' || parsed === null) {
      return null;
    }
    
    // Basic validation: should have id, postId, and createdAt for comment pagination
    // If any of these are missing or invalid, return null to start from beginning
    if (parsed.id && parsed.postId && parsed.createdAt) {
      // Validate the structure
      if (typeof parsed.id === 'string' && 
          typeof parsed.postId === 'string' && 
          typeof parsed.createdAt === 'string') {
        return parsed;
      }
    }
    
    return null;
  } catch (error) {
    // Invalid JSON or decoding error - return null to start from beginning
    return null;
  }
}

module.exports = {
  isValidUUID,
  validatePathParameter,
  validateLimit,
  validateNextToken,
};
