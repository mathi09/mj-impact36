/** The same keys as the English text, all filled in. A missing Malay sentence is a type error. */
export type SameKeys<T> = { [K in keyof T]: T[K] extends string ? string : SameKeys<T[K]> };
