import type { AllowedFont } from '@shared/constants';

const loadedFonts = new Set<string>(['Plus Jakarta Sans']);

export async function ensureHeroFontLoaded(font: AllowedFont): Promise<void> {
  if (loadedFonts.has(font)) return;
  try {
    switch (font) {
      case 'Poppins':
        await Promise.all([
          import('@fontsource/poppins/400.css'),
          import('@fontsource/poppins/600.css'),
          import('@fontsource/poppins/700.css'),
        ]);
        break;
      case 'Montserrat':
        await Promise.all([
          import('@fontsource/montserrat/400.css'),
          import('@fontsource/montserrat/600.css'),
          import('@fontsource/montserrat/700.css'),
        ]);
        break;
      case 'Playfair Display':
        await Promise.all([
          import('@fontsource/playfair-display/400.css'),
          import('@fontsource/playfair-display/600.css'),
          import('@fontsource/playfair-display/700.css'),
        ]);
        break;
      case 'Roboto':
        await Promise.all([
          import('@fontsource/roboto/400.css'),
          import('@fontsource/roboto/500.css'),
          import('@fontsource/roboto/700.css'),
        ]);
        break;
      case 'Inter':
        await Promise.all([
          import('@fontsource/inter/400.css'),
          import('@fontsource/inter/600.css'),
          import('@fontsource/inter/700.css'),
        ]);
        break;
      case 'Noto Sans Malayalam':
        await Promise.all([
          import('@fontsource/noto-sans-malayalam/400.css'),
          import('@fontsource/noto-sans-malayalam/600.css'),
          import('@fontsource/noto-sans-malayalam/700.css'),
        ]);
        break;
      default:
        break;
    }
    loadedFonts.add(font);
  } catch {
    // Graceful fallback to bundled Plus Jakarta Sans / DM Sans
  }
}

export function getFontFamilyCss(font: AllowedFont): string {
  switch (font) {
    case 'Noto Sans Malayalam':
      return "'Noto Sans Malayalam', 'Plus Jakarta Sans', sans-serif";
    case 'Playfair Display':
      return "'Playfair Display', Georgia, serif";
    default:
      return `'${font}', 'Noto Sans Malayalam', 'Plus Jakarta Sans', sans-serif`;
  }
}
