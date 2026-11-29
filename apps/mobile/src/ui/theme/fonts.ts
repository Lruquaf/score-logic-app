// Kept separate from tokens.ts: it requires .otf assets, which Node (contrast check) cannot load.
export const fontMap = {
  Figtree: require('../../../assets/fonts/Figtree-Regular.otf'),
  FigtreeMedium: require('../../../assets/fonts/Figtree-Medium.otf'),
  FigtreeSemiBold: require('../../../assets/fonts/Figtree-SemiBold.otf'),
  FigtreeBold: require('../../../assets/fonts/Figtree-Bold.otf'),
  FigtreeExtraBold: require('../../../assets/fonts/Figtree-ExtraBold.otf'),
}
