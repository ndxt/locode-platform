import { Image } from 'react-native';
import home from '../../assets/navigation/home.png';
import homeActive from '../../assets/navigation/home-active.png';
import chat from '../../assets/navigation/chat.png';
import chatActive from '../../assets/navigation/chat-active.png';
import profile from '../../assets/navigation/profile.png';
import profileActive from '../../assets/navigation/profile-active.png';
import menu from '../../assets/navigation/menu.png';
import menuActive from '../../assets/navigation/menu-active.png';
import more from '../../assets/navigation/more.png';
import moreActive from '../../assets/navigation/more-active.png';

const icons = {
  home: [home, homeActive],
  chat: [chat, chatActive],
  profile: [profile, profileActive],
  menu: [menu, menuActive],
  more: [more, moreActive],
};

export function NavigationIcon({
  kind,
  color,
  focused,
}: {
  kind: keyof typeof icons;
  color: string;
  focused: boolean;
}) {
  return (
    <Image
      source={icons[kind][focused ? 1 : 0]}
      style={{ width: 25, height: 25, tintColor: color }}
      fadeDuration={0}
      accessible={false}
    />
  );
}
