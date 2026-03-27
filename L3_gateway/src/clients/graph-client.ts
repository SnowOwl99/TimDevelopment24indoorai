/**
 * Microsoft Graph API Client
 * 
 * Handles communication with Microsoft Graph API to fetch user profile information.
 * This is part of L3 Gateway's identity responsibilities per SAD.
 * 
 * Usage:
 *   const graphClient = new GraphClient();
 *   const profile = await graphClient.getUserProfile(accessToken);
 */

import fetch, { Response } from 'node-fetch';
import { GatewayError } from '../types/errors';

export interface GraphUserProfile {
  id: string;
  displayName?: string;
  mail?: string;
  userPrincipalName?: string;
  department?: string;
  jobTitle?: string;
  officeLocation?: string;
  companyName?: string;
}

export class GraphClient {
  private readonly baseUrl = 'https://graph.microsoft.com/v1.0';
  private readonly timeout = 10000; // 10 seconds

  /**
   * Get user profile from Microsoft Graph API
   * 
   * @param accessToken Microsoft Graph access token (requires User.Read scope)
   * @returns User profile with department, jobTitle, etc.
   * @throws GatewayError if request fails
   */
  async getUserProfile(accessToken: string): Promise<GraphUserProfile> {
    const url = `${this.baseUrl}/me?$select=id,displayName,mail,userPrincipalName,department,jobTitle,officeLocation,companyName`;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text().catch(() => 'Unknown error');
        let errorMessage = `Microsoft Graph API error: ${response.status} ${response.statusText}`;
        
        try {
          const errorJson = JSON.parse(errorText);
          if (errorJson.error?.message) {
            errorMessage += ` - ${errorJson.error.message}`;
          } else if (errorText && errorText.length < 500) {
            errorMessage += ` - ${errorText}`;
          }
        } catch {
          if (errorText && errorText.length < 500) {
            errorMessage += ` - ${errorText}`;
          }
        }

        throw new GatewayError(errorMessage, response.status);
      }

      const data = await response.json();
      return data as GraphUserProfile;
    } catch (error) {
      if (error instanceof GatewayError) {
        throw error;
      }
      
      if (error instanceof Error && error.name === 'AbortError') {
        throw new GatewayError('Microsoft Graph API request timeout', 504);
      }

      throw new GatewayError(
        `Failed to fetch user profile from Microsoft Graph: ${error instanceof Error ? error.message : 'Unknown error'}`,
        500
      );
    }
  }
}

