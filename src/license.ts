import os from 'node:os'
import crypto from 'node:crypto'
import { APP_CONFIG } from './config.js'
import type { LicenseConfig, LicenseValidationResult } from './types.js'

/**
 * Generates a stable machine fingerprint for hardware-bound licensing.
 */
export function getMachineFingerprint(): string {
  try {
    const raw = `${os.hostname()}-${os.platform()}-${os.arch()}-${os.userInfo().username}`
    return crypto.createHash('sha256').update(raw).digest('hex').substring(0, 16).toUpperCase()
  } catch {
    return 'STANDARD-MACHINE-01'
  }
}

export class LicenseController {
  private config: LicenseConfig
  private cachedValidation: LicenseValidationResult | null = null
  private machineId: string

  constructor(config?: Partial<LicenseConfig>) {
    this.config = {
      firebaseDatabaseUrl: config?.firebaseDatabaseUrl || APP_CONFIG.firebaseDbUrl,
      firebaseApiKey: config?.firebaseApiKey || APP_CONFIG.firebaseApiKey,
      licenseKey: config?.licenseKey || APP_CONFIG.licenseKey,
      offlineMasterKey: config?.offlineMasterKey || APP_CONFIG.masterLicenseKey
    }
    this.machineId = getMachineFingerprint()
  }

  public updateConfig(newConfig: Partial<LicenseConfig>) {
    this.config = { ...this.config, ...newConfig }
    this.cachedValidation = null
  }

  public getMachineId(): string {
    return this.machineId
  }

  public getCachedResult(): LicenseValidationResult | null {
    return this.cachedValidation
  }

  /**
   * Validate a license key either against Firebase Realtime Database or master offline key.
   */
  public async validateLicense(providedKey?: string): Promise<LicenseValidationResult> {
    const key = (providedKey || this.config.licenseKey || '').trim()

    // 1. If licensing is disabled in config, automatically grant all features
    if (!APP_CONFIG.requireLicense && !key) {
      const result: LicenseValidationResult = {
        valid: true,
        licenseKey: 'DEV-MODE',
        customerName: 'Developer Mode',
        expiresAt: '2099-12-31',
        status: 'active',
        machineId: this.machineId,
        message: 'Running in developer mode (no license enforced)',
        features: {
          broadcasting: true,
          groupExtraction: true,
          multiSession: true,
          warmer: true
        }
      }
      this.cachedValidation = result
      return result
    }

    if (!key) {
      const result: LicenseValidationResult = {
        valid: false,
        status: 'invalid',
        machineId: this.machineId,
        message: 'No license key provided. Please activate your license.',
        features: {
          broadcasting: false,
          groupExtraction: false,
          multiSession: false,
          warmer: false
        }
      }
      this.cachedValidation = result
      return result
    }

    // 2. Offline master key check (useful for instant dev/admin access)
    if (key === this.config.offlineMasterKey) {
      const result: LicenseValidationResult = {
        valid: true,
        licenseKey: key,
        customerName: 'Master Administrator',
        expiresAt: '2099-12-31',
        status: 'active',
        machineId: this.machineId,
        message: 'Master Offline License successfully verified.',
        features: {
          broadcasting: true,
          groupExtraction: true,
          multiSession: true,
          warmer: true
        }
      }
      this.cachedValidation = result
      return result
    }

    // 3. Online Firebase verification
    if (this.config.firebaseDatabaseUrl) {
      try {
        let baseUrl = this.config.firebaseDatabaseUrl.replace(/\/+$/, '')
        const sanitizedKey = encodeURIComponent(key)
        const queryUrl = `${baseUrl}/licenses/${sanitizedKey}.json`

        const response = await fetch(queryUrl)
        if (!response.ok) {
          throw new Error(`Firebase returned HTTP status ${response.status}`)
        }

        const data = await response.json()
        if (!data) {
          const result: LicenseValidationResult = {
            valid: false,
            licenseKey: key,
            status: 'invalid',
            machineId: this.machineId,
            message: 'License key not found in Firebase database.',
            features: {
              broadcasting: false,
              groupExtraction: false,
              multiSession: false,
              warmer: false
            }
          }
          this.cachedValidation = result
          return result
        }

        // Check active status
        if (data.status && data.status !== 'active') {
          const result: LicenseValidationResult = {
            valid: false,
            licenseKey: key,
            customerName: data.customerName,
            status: 'invalid',
            machineId: this.machineId,
            message: `License is currently ${data.status}.`,
            features: {
              broadcasting: false,
              groupExtraction: false,
              multiSession: false,
              warmer: false
            }
          }
          this.cachedValidation = result
          return result
        }

        // Check expiration
        if (data.expiresAt) {
          const expiryDate = new Date(data.expiresAt)
          if (expiryDate.getTime() < Date.now()) {
            const result: LicenseValidationResult = {
              valid: false,
              licenseKey: key,
              customerName: data.customerName,
              expiresAt: data.expiresAt,
              status: 'expired',
              machineId: this.machineId,
              message: `License expired on ${data.expiresAt}.`,
              features: {
                broadcasting: false,
                groupExtraction: false,
                multiSession: false,
                warmer: false
              }
            }
            this.cachedValidation = result
            return result
          }
        }

        // Check hardware lock if configured
        if (data.machineId && data.machineId !== this.machineId) {
          const result: LicenseValidationResult = {
            valid: false,
            licenseKey: key,
            customerName: data.customerName,
            status: 'device_mismatch',
            machineId: this.machineId,
            message: `License locked to machine ID: ${data.machineId}. This machine is ${this.machineId}.`,
            features: {
              broadcasting: false,
              groupExtraction: false,
              multiSession: false,
              warmer: false
            }
          }
          this.cachedValidation = result
          return result
        }

        // Valid license!
        const result: LicenseValidationResult = {
          valid: true,
          licenseKey: key,
          customerName: data.customerName || 'Licensed Customer',
          expiresAt: data.expiresAt || 'Lifetime',
          status: 'active',
          machineId: this.machineId,
          message: 'License verified successfully via Firebase.',
          features: {
            broadcasting: data.features?.broadcasting ?? true,
            groupExtraction: data.features?.groupExtraction ?? true,
            multiSession: data.features?.multiSession ?? true,
            warmer: data.features?.warmer ?? true
          }
        }
        this.cachedValidation = result
        return result
      } catch (err: any) {
        // Fallback error result
        const result: LicenseValidationResult = {
          valid: false,
          licenseKey: key,
          status: 'invalid',
          machineId: this.machineId,
          message: `Firebase license check failed: ${err.message}`,
          features: {
            broadcasting: false,
            groupExtraction: false,
            multiSession: false,
            warmer: false
          }
        }
        this.cachedValidation = result
        return result
      }
    }

    // Default if no Firebase configured:
    const result: LicenseValidationResult = {
      valid: false,
      licenseKey: key,
      status: 'invalid',
      machineId: this.machineId,
      message: 'License key invalid or Firebase not configured.',
      features: {
        broadcasting: false,
        groupExtraction: false,
        multiSession: false,
        warmer: false
      }
    }
    this.cachedValidation = result
    return result
  }
}
