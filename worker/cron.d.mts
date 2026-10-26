export interface ParsedCron { minute: Set<number>, hour: Set<number>, dom: Set<number>, month: Set<number>, dow: Set<number>, domStar: boolean, dowStar: boolean, source: string }
export function parseCron(expression: string): ParsedCron
export function nextRun(expression: string | ParsedCron, from?: Date): Date | null
export function nextRuns(expression: string, count: number, from?: Date): Date[]
export function minGapMinutes(expression: string, from?: Date): number
export function describeCron(expression: string): string
