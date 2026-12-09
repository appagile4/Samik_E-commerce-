import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';
import { registerDecorator, ValidationArguments, ValidationOptions } from 'class-validator';

export function createGlobalValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: true },
    exceptionFactory: (errors: ValidationError[]) => {
      const formatted = flattenValidationErrors(errors);
      return new BadRequestException({
        message: 'Validation failed',
        errorCode: 'VALIDATION_ERROR',
        errors: formatted,
      });
    },
  });
}

function flattenValidationErrors(
  errors: ValidationError[],
  parentPath = '',
): Array<{ field: string; constraints: string[] }> {
  const result: Array<{ field: string; constraints: string[] }> = [];
  for (const err of errors) {
    const fieldPath = parentPath ? `${parentPath}.${err.property}` : err.property;
    if (err.constraints) {
      result.push({
        field: fieldPath,
        constraints: Object.values(err.constraints),
      });
    }
    if (err.children && err.children.length > 0) {
      result.push(...flattenValidationErrors(err.children, fieldPath));
    }
  }
  return result;
}

export function IsNepalPhone(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isNepalPhone',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid Nepal phone number (+977XXXXXXXXXX or 98/97XXXXXXXX)`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string') return false;
          return /^(\+977)?(9[6-8]\d{8}|0\d{7,8})$/.test(value.replace(/[\s-]/g, ''));
        },
      },
    });
  };
}

export function IsNepalPan(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isNepalPan',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid 9-digit Nepal PAN number`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown, _args: ValidationArguments) {
          if (typeof value !== 'string') return false;
          return /^\d{9}$/.test(value.trim());
        },
      },
    });
  };
}

export function normalizePhoneNumber(raw: string): string {
  let cleaned = raw.trim().replace(/[\s()-]/g, '');
  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }
  if (/^\+9770(9[6-8]\d{8})$/.test(cleaned)) {
    return `+977${cleaned.slice(5)}`;
  }
  if (cleaned.startsWith('+')) return cleaned;
  if (/^0(9[6-8]\d{8})$/.test(cleaned)) return `+977${cleaned.slice(1)}`;
  if (/^9[6-8]\d{8}$/.test(cleaned)) return `+977${cleaned}`;
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
  return `+${cleaned}`;
}

export function IsInternationalPhone(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isInternationalPhone',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid phone number with country code (e.g. +97798XXXXXXXX or +9198XXXXXXXX)`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string') return false;
          const raw = value.trim().replace(/[\s()-]/g, '');
          if (!raw) return false;
          const candidate =
            raw.startsWith('+') ||
            raw.startsWith('00') ||
            /^0?9[6-8]\d{8}$/.test(raw) ||
            /^[6-9]\d{9}$/.test(raw)
              ? normalizePhoneNumber(raw)
              : raw;
          return /^\+[1-9]\d{7,14}$/.test(candidate);
        },
      },
    });
  };
}

export function IsFlexiblePan(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isFlexiblePan',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid PAN (9-digit numeric or 10-char alphanumeric ABCDE1234F)`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string') return false;
          const upper = value.trim().toUpperCase();
          return /^\d{9}$/.test(upper) || /^[A-Z]{5}\d{4}[A-Z]$/.test(upper);
        },
      },
    });
  };
}

export function IsGstinOrVat(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isGstinOrVat',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid 15-char GSTIN or 9-digit VAT number`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string' || !value.trim()) return true;
          const upper = value.trim().toUpperCase();
          return /^\d{9}$/.test(upper) || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(upper);
        },
      },
    });
  };
}

export function IsIfscOrBankCode(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isIfscOrBankCode',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid 11-char IFSC (e.g. HDFC0001234) or bank branch code`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string') return false;
          const upper = value.trim().toUpperCase();
          return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(upper) || /^[A-Z0-9-]{4,16}$/.test(upper);
        },
      },
    });
  };
}

export function IsPostalOrPinCode(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isPostalOrPinCode',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid 5 or 6 digit PIN/Postal code`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string') return false;
          return /^\d{5,6}$/.test(value.trim());
        },
      },
    });
  };
}

export function sanitizeMongoQuery<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeMongoQuery(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (key.startsWith('$') || key.includes('.')) {
        continue;
      }
      clean[key] = sanitizeMongoQuery(val);
    }
    return clean as T;
  }
  return input;
}
