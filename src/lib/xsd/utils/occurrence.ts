export const sum = (numbers: number[]): number => numbers.reduce((total, n) => total + n, 0);

/** Without this, 0 times unbounded would not be a number. */
export const times = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : a * b);
