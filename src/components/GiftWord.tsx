// "Tesoros Navideños" in gift-wrap lettering: a chunky face where every letter is cut from a wrapping paper and tied with
// a ribbon, with a bow on the first letter of each word. All CSS; screen readers get the plain words.
import React from 'react';
import { Codystar, Dancing_Script, Lilita_One } from 'next/font/google';
import { useLanguage } from '@/context/LanguageContext';

const face = Lilita_One({ weight: '400', subsets: ['latin'], display: 'swap' });
const script = Dancing_Script({ weight: '700', subsets: ['latin'], display: 'swap' });
// A face drawn in dots: every dot is a bulb.
const bulbs = Codystar({ weight: '400', subsets: ['latin'], display: 'swap' });
const BULBS = ['light-red', 'light-gold', 'light-green', 'light-white'];
const PAPERS = ['gift-red', 'gift-green', 'gift-champagne', 'gift-silver'];

function Bow() {
  return (
    <svg viewBox="0 0 40 24" className="gift-bow" aria-hidden="true">
      <path d="M20 16C12 2 2 2 4 10s10 8 16 6zM20 16C28 2 38 2 36 10s-10 8-16 6z" fill="#e8cc8c" stroke="#8a6a2c" strokeWidth="1.2" />
      <path d="M19 16l-7 8M21 16l7 8" stroke="#e8cc8c" strokeWidth="3" strokeLinecap="round" />
      <circle cx="20" cy="15" r="3.6" fill="#f6e3b0" stroke="#8a6a2c" strokeWidth="1.2" />
    </svg>
  );
}

/** A countdown number in the same wrapping paper; the paper changes from box to box. */
export function GiftNumber({ value, box }: { value: string; box: number }) {
  return (
    <span className={`gift-number ${face.className}`}>
      {Array.from(value).map((digit, i) => (
        <span key={i} className="gift-letter"><span className={`gift-paper ${PAPERS[box % PAPERS.length]}`}>{digit}</span></span>
      ))}
    </span>
  );
}

/** The bow that ties a countdown box like a present. */
export function GiftBow() {
  return <Bow />;
}

/** «Catálogo Navideño» in handwriting: the name the live holiday campaign goes by. */
export function HolidayTitle() {
  const { t } = useLanguage();
  return <span className={`holiday-script ${script.className}`}>{t('Catálogo Navideño', 'Christmas Catalogue')}</span>;
}

/** «Tesoros Navideños» as a string of Christmas lights, for the home page, where the gift lettering would repeat the splash. */
export function LightsWord() {
  const { t } = useLanguage();
  const text = t('Tesoros Navideños', 'Christmas Treasures');
  let n = 0;
  return (
    <p className={`light-words ${bulbs.className}`}>
      <span className="sr-only">{text}</span>
      {text.split(' ').map((word) => (
        <span key={word} className="gift-word" aria-hidden="true">
          {Array.from(word).map((letter, i) => (
            <span key={i} className={`light-letter ${BULBS[n++ % BULBS.length]}`}>{letter}</span>
          ))}
        </span>
      ))}
    </p>
  );
}

export default function GiftWord() {
  const { t } = useLanguage();
  const text = t('Tesoros Navideños', 'Christmas Treasures');
  let n = 0;
  return (
    <p className={`gift-words ${face.className}`}>
      <span className="sr-only">{text}</span>
      {text.split(' ').map((word) => (
        <span key={word} className="gift-word" aria-hidden="true">
          {Array.from(word).map((letter, i) => (
            <span key={i} className="gift-letter">
              {i === 0 ? <Bow /> : null}
              <span className={`gift-paper ${PAPERS[n++ % PAPERS.length]}`}>{letter}</span>
            </span>
          ))}
        </span>
      ))}
    </p>
  );
}
