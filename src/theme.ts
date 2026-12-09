import { Platform, ViewStyle } from 'react-native';

export const C = {
  pink: '#E8567A',
  pinkDark: '#C93D62',
  pinkSoft: '#FDECF1',
  pinkLine: '#F6CCD8',
  bg: '#FFF8FA',
  card: '#FFFFFF',
  text: '#221A1E',
  muted: '#8C7F86',
  faint: '#B9ADB3',
  line: '#F2E6EA',
  danger: '#D14343',
  green: '#2E9E6A',
  greenSoft: '#E5F6EE',
};

export const R = { sm: 10, md: 14, lg: 20, pill: 999 };

export const shadow: ViewStyle = Platform.select({
  web: { boxShadow: '0 2px 10px rgba(120, 40, 70, 0.08)' } as ViewStyle,
  default: {
    shadowColor: '#7A2846',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
})!;
