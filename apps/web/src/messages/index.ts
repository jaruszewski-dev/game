import enActions from './en/actions.json';
import enAuth from './en/auth.json';
import enCharacter from './en/character.json';
import enCharacterPreview from './en/characterPreview.json';
import enCommon from './en/common.json';
import enCrops from './en/crops.json';
import enErrors from './en/errors.json';
import enGame from './en/game.json';
import enHome from './en/home.json';
import enHud from './en/hud.json';
import enLanguageSwitcher from './en/languageSwitcher.json';
import enMarket from './en/market.json';
import enMinWidth from './en/minWidth.json';
import enModelPreview from './en/modelPreview.json';
import enObstacles from './en/obstacles.json';
import enShop from './en/shop.json';
import enSound from './en/sound.json';
import enSoundPreview from './en/soundPreview.json';
import enUiPreview from './en/uiPreview.json';
import plActions from './pl/actions.json';
import plAuth from './pl/auth.json';
import plCharacter from './pl/character.json';
import plCharacterPreview from './pl/characterPreview.json';
import plCommon from './pl/common.json';
import plCrops from './pl/crops.json';
import plErrors from './pl/errors.json';
import plGame from './pl/game.json';
import plHome from './pl/home.json';
import plHud from './pl/hud.json';
import plLanguageSwitcher from './pl/languageSwitcher.json';
import plMarket from './pl/market.json';
import plMinWidth from './pl/minWidth.json';
import plModelPreview from './pl/modelPreview.json';
import plObstacles from './pl/obstacles.json';
import plShop from './pl/shop.json';
import plSound from './pl/sound.json';
import plSoundPreview from './pl/soundPreview.json';
import plUiPreview from './pl/uiPreview.json';

/** Nazwa pliku JSON to klucz główny, dzięki czemu `nameKey` z game-data działa wprost w `t()`. */
export const messages = {
  pl: {
    actions: plActions,
    auth: plAuth,
    character: plCharacter,
    characterPreview: plCharacterPreview,
    common: plCommon,
    crops: plCrops,
    errors: plErrors,
    game: plGame,
    home: plHome,
    hud: plHud,
    languageSwitcher: plLanguageSwitcher,
    market: plMarket,
    minWidth: plMinWidth,
    modelPreview: plModelPreview,
    obstacles: plObstacles,
    shop: plShop,
    sound: plSound,
    soundPreview: plSoundPreview,
    uiPreview: plUiPreview,
  },
  en: {
    actions: enActions,
    auth: enAuth,
    character: enCharacter,
    characterPreview: enCharacterPreview,
    common: enCommon,
    crops: enCrops,
    errors: enErrors,
    game: enGame,
    home: enHome,
    hud: enHud,
    languageSwitcher: enLanguageSwitcher,
    market: enMarket,
    minWidth: enMinWidth,
    modelPreview: enModelPreview,
    obstacles: enObstacles,
    shop: enShop,
    sound: enSound,
    soundPreview: enSoundPreview,
    uiPreview: enUiPreview,
  },
};
