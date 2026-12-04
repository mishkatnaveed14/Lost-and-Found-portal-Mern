export function evaluatePasswordRules(password) {
  const checks = [
    { key: 'length', label: 'At least 8 characters', passed: password.length >= 8 },
    { key: 'upper', label: '1 uppercase letter (A-Z)', passed: /[A-Z]/.test(password) },
    { key: 'lower', label: '1 lowercase letter (a-z)', passed: /[a-z]/.test(password) },
    { key: 'digit', label: '1 number (0-9)', passed: /[0-9]/.test(password) },
    { key: 'special', label: '1 special character (!@#$...)', passed: /[^A-Za-z0-9\s]/.test(password) },
  ];
  return {
    valid: checks.every((c) => c.passed),
    checks,
  };
}
