/**
 * 列出本地 SVG 图标名（不含目录与扩展名），供菜单与图标组件按需解析。
 * @returns 本地图标名列表
 */
export function getLocalIcons() {
  const svgIcons = import.meta.glob('/src/assets/svg-icon/*.svg');

  const keys = Object.keys(svgIcons)
    .map(item => item.split('/').at(-1)?.replace('.svg', '') || '')
    .filter(Boolean);

  return keys;
}
