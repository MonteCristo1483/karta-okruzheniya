// Жилость здания: только явное true/1/"1"/"true". Отсутствующий is_home
// не считается жилым автоматически — иначе нежилое здание получает индекс.
export function isResidentialFlag(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "true";
}
