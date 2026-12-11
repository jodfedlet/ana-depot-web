/**
 * Editorial photographs of storefront sections (CC0, `src/assets/editorial/CREDITS.md`). They illustrate shopping, preparing and receiving; they never stand for a
 * product on sale, which always shows the store's own photograph. This is the only module that names them, so the store's own pictures can replace them here.
 */
import cartons480 from "@/assets/editorial/cartons-480.webp";
import cartons960 from "@/assets/editorial/cartons-960.webp";
import counter480 from "@/assets/editorial/counter-480.webp";
import counter960 from "@/assets/editorial/counter-960.webp";
import paint480 from "@/assets/editorial/paint-480.webp";
import paint960 from "@/assets/editorial/paint-960.webp";
import preparing480 from "@/assets/editorial/preparing-480.webp";
import preparing960 from "@/assets/editorial/preparing-960.webp";
import shelf480 from "@/assets/editorial/shelf-480.webp";
import shelf960 from "@/assets/editorial/shelf-960.webp";
import textiles480 from "@/assets/editorial/textiles-480.webp";
import textiles960 from "@/assets/editorial/textiles-960.webp";
import supplies480 from "@/assets/editorial/supplies-480.webp";
import supplies960 from "@/assets/editorial/supplies-960.webp";
import workshop480 from "@/assets/editorial/workshop-480.webp";
import workshop960 from "@/assets/editorial/workshop-960.webp";
import living480 from "@/assets/editorial/living-480.webp";
import living960 from "@/assets/editorial/living-960.webp";
import livingTall480 from "@/assets/editorial/livingTall-480.webp";
import livingTall960 from "@/assets/editorial/livingTall-960.webp";
import kitchen480 from "@/assets/editorial/kitchen-480.webp";
import kitchen960 from "@/assets/editorial/kitchen-960.webp";
import electronics480 from "@/assets/editorial/electronics-480.webp";
import electronics960 from "@/assets/editorial/electronics-960.webp";
import essentials480 from "@/assets/editorial/essentials-480.webp";
import essentials960 from "@/assets/editorial/essentials-960.webp";
import devices480 from "@/assets/editorial/devices-480.webp";
import devices960 from "@/assets/editorial/devices-960.webp";

const photo = (small: string, large: string, width: number, height: number) => ({ src: large, srcSet: `${small} 480w, ${large} 960w`, width, height });

export const EDITORIAL = {
  shelf: photo(shelf480, shelf960, 960, 1200),
  textiles: photo(textiles480, textiles960, 960, 720),
  workshop: photo(workshop480, workshop960, 960, 720),
  preparing: photo(preparing480, preparing960, 960, 640),
  counter: photo(counter480, counter960, 960, 640),
  cartons: photo(cartons480, cartons960, 960, 640),
  supplies: photo(supplies480, supplies960, 960, 640),
  paint: photo(paint480, paint960, 960, 640),
  living: photo(living480, living960, 960, 640),
  livingTall: photo(livingTall480, livingTall960, 960, 1200),
  kitchen: photo(kitchen480, kitchen960, 960, 1200),
  electronics: photo(electronics480, electronics960, 960, 1200),
  essentials: photo(essentials480, essentials960, 960, 960),
  devices: photo(devices480, devices960, 960, 960),
} as const;
