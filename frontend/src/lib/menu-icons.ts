import {
  RiBarChart2Line,
  RiTerminalBoxLine,
  RiFileListLine,
  RiMenu2Line,
  RiSettings3Line,
  RiShieldUserLine,
  RiAccountCircleLine,
  RiGroupLine,
} from '@remixicon/vue'

const icons: Record<string, typeof RiFileListLine> = {
  '/console': RiTerminalBoxLine,
  '/console/dashboard': RiBarChart2Line,
  '/console/users': RiGroupLine,
  '/console/roles': RiShieldUserLine,
  '/console/menus': RiMenu2Line,
  '/console/settings': RiSettings3Line,
  '/console/profile': RiAccountCircleLine,
}
const menuIconNames: Record<string, typeof RiFileListLine> = {
  ChartHistogramIcon: RiBarChart2Line,
  ComputerTerminal01Icon: RiTerminalBoxLine,
  File01Icon: RiFileListLine,
  MenuSquareIcon: RiMenu2Line,
  Settings02Icon: RiSettings3Line,
  ShieldUserIcon: RiShieldUserLine,
  UserCircleIcon: RiAccountCircleLine,
  UserGroupIcon: RiGroupLine,
}
export function menuIcon(path: string | null, name?: string) {
  if (name && Object.hasOwn(menuIconNames, name)) return menuIconNames[name]!
  return icons[path ?? ''] ?? RiFileListLine
}
