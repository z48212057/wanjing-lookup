export const startLocations = [
  { number: 2, skill: "移动" },
  { number: 3, skill: "查看" },
  { number: 4, skill: "接触" },
  { number: 5, skill: "帮助" },
  { number: 6, skill: "获取" },
  { number: 7, skill: "压制" }
] as const;

export function worldPageFor(number: number) {
  if (number === 0 || number === 50) return 50;
  return number >= 2 && number <= 49 ? number : undefined;
}
