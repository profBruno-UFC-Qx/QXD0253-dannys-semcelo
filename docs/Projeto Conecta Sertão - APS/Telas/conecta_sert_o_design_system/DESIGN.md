---
name: Conecta Sertão Design System
colors:
  surface: '#f8f9ff'
  surface-dim: '#d0dbed'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e6eeff'
  surface-container-high: '#dee9fc'
  surface-container-highest: '#d9e3f6'
  on-surface: '#121c2a'
  on-surface-variant: '#444653'
  inverse-surface: '#27313f'
  inverse-on-surface: '#eaf1ff'
  outline: '#757684'
  outline-variant: '#c4c5d5'
  surface-tint: '#3755c3'
  primary: '#00288e'
  on-primary: '#ffffff'
  primary-container: '#1e40af'
  on-primary-container: '#a8b8ff'
  inverse-primary: '#b8c4ff'
  secondary: '#9d4300'
  on-secondary: '#ffffff'
  secondary-container: '#fd761a'
  on-secondary-container: '#5c2400'
  tertiary: '#003272'
  on-tertiary: '#ffffff'
  tertiary-container: '#00489e'
  on-tertiary-container: '#9cbbff'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dde1ff'
  primary-fixed-dim: '#b8c4ff'
  on-primary-fixed: '#001453'
  on-primary-fixed-variant: '#173bab'
  secondary-fixed: '#ffdbca'
  secondary-fixed-dim: '#ffb690'
  on-secondary-fixed: '#341100'
  on-secondary-fixed-variant: '#783200'
  tertiary-fixed: '#d8e2ff'
  tertiary-fixed-dim: '#adc6ff'
  on-tertiary-fixed: '#001a42'
  on-tertiary-fixed-variant: '#004395'
  background: '#f8f9ff'
  on-background: '#121c2a'
  surface-variant: '#d9e3f6'
typography:
  headline-xl:
    fontFamily: Inter
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 48px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Inter
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
  headline-md:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
  headline-sm:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  body-lg:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  body-md:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  label-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 20px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.05em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  base: 8px
  xs: 4px
  sm: 12px
  md: 24px
  lg: 40px
  xl: 64px
  gutter: 16px
  margin-mobile: 16px
  margin-desktop: 32px
---

## Brand & Style
The design system is built to bridge the gap between social technology and regional warmth. It serves a dual purpose: providing a reliable, institutional framework for logistics (donations/volunteering) while maintaining a welcoming, community-focused atmosphere for the people of Quixadá.

The aesthetic follows a **Modern Corporate** approach infused with **High-Contrast accessibility**. It prioritizes clarity, utilizing generous whitespace and a "human-centric" layout. Design elements are structured to feel dependable yet approachable, using soft edges to reduce friction in the user journey and high-contrast accents to drive critical social actions.

## Colors
The palette is anchored by **Azul Royal**, symbolizing institutional trust and stability. This is balanced by **Terracota Sertão**, a high-energy accent color used exclusively for primary calls to action, connecting the digital experience to the earthy tones of the Ceará landscape.

- **Primary (Azul Royal):** Used for structural elements, headers, and navigation to establish authority.
- **Interactive (Azul Médio):** Reserved for links and hover states to provide clear feedback.
- **Accent (Terracota):** High-priority CTAs only. Its use should be surgical to maintain its impact.
- **Backgrounds:** Utilizes a tiered system of pale blues to define content areas without the harshness of pure grey scales.
- **Neutrals:** Dark Gray is used for all body text to ensure WCAG 2.1 AAA compliance against white and pale blue backgrounds.

## Typography
**Inter** is selected for its exceptional legibility and systematic feel. The hierarchy is designed to be "heavy-top" to ensure users can quickly scan headers to find donation categories or urgent needs.

- **Weight Usage:** Bold (700) is reserved for primary page headers. Semi-bold (600) is used for card titles and section headers. Regular (400) is used for all long-form text.
- **Accessibility:** Body text never drops below 16px to ensure readability for a diverse range of volunteers and donors. 
- **Scale:** On mobile devices, headline sizes are aggressively capped to ensure titles do not wrap awkwardly, maintaining a clean vertical rhythm.

## Layout & Spacing
The layout follows a **Fluid Grid** system with a focus on generous touch targets. The spacing rhythm is based on an 8px square grid, ensuring mathematical consistency across all components.

- **Mobile:** 4-column grid with 16px margins. Bottom navigation is used for primary app functions to ensure easy thumb reach.
- **Desktop:** 12-column grid with a maximum content width of 1200px. Margins expand to 32px or more to allow the content to "breathe."
- **Touch Targets:** All interactive elements (buttons, links, chips) maintain a minimum height of 48px to accommodate all users comfortably.

## Elevation & Depth
This design system uses **Tonal Layering** combined with **Ambient Shadows** to create a sense of hierarchy. 

- **Level 0 (Background):** `Azul Pastel (#EFF6FF)` acts as the canvas.
- **Level 1 (Cards/Surfaces):** White surfaces with a soft, 15% opacity Azul Royal shadow (0px 4px 12px). This creates a "lifted" effect that distinguishes actionable content from the background.
- **Level 2 (Modals/Overlays):** Elevated with a deeper shadow (0px 12px 24px) and a subtle 1px border in `Light Gray (#E5E7EB)` to maintain edge definition.
- **Interactions:** On press/active states, elements should visually "sink" by reducing shadow spread, providing tactile feedback.

## Shapes
The shape language is **Rounded**, avoiding sharp corners to evoke a sense of friendliness and community safety. 

- **Standard Elements:** Buttons and input fields use a `0.5rem (8px)` radius.
- **Containers:** Cards and large sections use `1rem (16px)` to create a softer, more modern framing.
- **Badges/Chips:** Use full-round (pill) shapes to distinguish them from actionable buttons.

## Components
Consistent component styling ensures the app feels cohesive and trustworthy.

- **Buttons:**
  - **Primary (Terracota):** Used for "Quero Doar." White text, bold weight, 48px height.
  - **Secondary (Azul Royal):** Outline or solid for navigation and secondary actions.
- **Cards:** White background, 16px padding, 16px corner radius. Used for donation listings, volunteer opportunities, and impact stories.
- **Status Badges:** Used for "Critical" (Red), "Ongoing" (Amber), or "Completed" (Green). High-contrast text on a pale version of the semantic color.
- **Progress Bars:** Used to show donation goals. Azul Royal for the fill, Light Gray for the track.
- **Input Fields:** 1px Light Gray border, 8px radius. Label text in Label-md style above the field. Focus state uses a 2px Azul Médio ring.
- **Outline Icons:** Medium stroke weight icons (Lucide/Feather style) to maintain a lightweight, modern feel.