import { envValidationSchema } from './env.validation';

describe('envValidationSchema', () => {
  // A value missing here stops every service from starting
  it.each(['dummy', 'sandbox', 'production'])('accepts PAYMENT_MODE=%s', (mode) => {
    const { error } = envValidationSchema.extract('PAYMENT_MODE').validate(mode);
    expect(error).toBeUndefined();
  });
});
