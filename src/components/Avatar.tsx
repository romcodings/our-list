import { Image, Text, View } from 'react-native';
import { Avatars, Who } from '../sync';

const EMOJI: Record<Who, string> = { him: '🧑', her: '👩' };

// A person's chosen picture in a circle, or their emoji if none is set.
export function Avatar({ who, avatars, size, faded }: {
  who: Who; avatars: Avatars; size: number; faded?: boolean;
}) {
  const image = avatars[who];
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', opacity: faded ? 0.5 : 1 }}>
      {image
        ? <Image source={{ uri: image }} style={{ width: size, height: size, borderRadius: size / 2 }} />
        : <Text style={{ fontSize: size * 0.8, lineHeight: size * 1.05 }}>{EMOJI[who]}</Text>}
    </View>
  );
}
