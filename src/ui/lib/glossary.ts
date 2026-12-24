/** Short explanations shown when the player taps an underlined term */
export const GLOSSARY = {
  unitCost: {
    term: 'Stückkosten',
    text: 'Material und Arbeit für ein einziges Auto. Miete, Gehälter und Entwicklung kommen noch dazu.',
  },
  contribution: {
    term: 'Rohgewinn',
    text: 'Einnahmen aus den verkauften Autos minus deren Stückkosten. Davon müssen Werke, Händler, Entwicklung und Gehälter bezahlt werden.',
  },
  netResult: {
    term: 'Ergebnis',
    text: 'Was nach allen Ausgaben des Quartals übrig bleibt. Ist es negativ, sinkt die Kasse.',
  },
  fixedCosts: {
    term: 'Fixkosten',
    text: 'Kosten, die jedes Quartal anfallen, auch wenn das Werk kein einziges Auto baut.',
  },
  capacity: {
    term: 'Kapazität',
    text: 'So viele Autos kann ein Werk in einem Quartal höchstens bauen.',
  },
  retooling: {
    term: 'Umrüstung',
    text: 'Beim Wechsel auf ein anderes Modell steht die Linie still, beim Umbau auf eine neue Fertigung das ganze Werk. Die Fixkosten laufen weiter. Eine Manufaktur wechselt Modelle ohne Umrüstung.',
  },
  line: {
    term: 'Linien',
    text: 'Auf jeder Linie entsteht ein Modell mit seinen Varianten. Alle Linien teilen sich die Kapazität des Werks. Eine Gruppenfertigung hat Platz für 2, ein Fließbandwerk für 3 Linien, und mit jedem Hallenausbau kommt eine dazu.',
  },
  creditLine: {
    term: 'Kreditrahmen',
    text: 'So viel Schulden erlaubt die Bank insgesamt. Er steigt mit Werken, Kasse, Umsatz und guter Bonität.',
  },
  creditRating: {
    term: 'Bonität',
    text: 'Wie sehr die Bank Ihrer Firma vertraut, von 0 bis 100. Gewinne heben sie, Schulden und Verluste senken sie.',
  },
  dealers: {
    term: 'Händlernetz',
    text: 'Händler bestimmen, wie viele Kunden Ihre Autos sehen und wie viele Autos pro Quartal verkauft werden können.',
  },
  awareness: {
    term: 'Bekanntheit',
    text: 'Anteil der Kunden, die Ihre Marke in dieser Region kennen. Verkäufe und Werbung erhöhen sie.',
  },
  interested: {
    term: 'Interessenten',
    text: 'Kunden, die Ihr Auto kaufen würden, wenn genug Autos da wären und die Händler Zeit hätten.',
  },
  skillPoints: {
    term: 'Kompetenzpunkte',
    text: 'Sammeln sich mit jedem Quartal durch Bauen, Verkaufen und Entwickeln an. Sie fließen in den Lernplan, mit dem Ihre Firma über mehrere Quartale dauerhaft bessere Arbeitsweisen lernt.',
  },
  techVsSkill: {
    term: 'Technik oder Kompetenz?',
    text: 'Techniken sind Erfindungen, die Ihre Ingenieure mit Entwicklungsgeld erforschen. Kompetenzen sind Können der Firma, das sie mit Kompetenzpunkten lernt. Beides dauert mehrere Quartale und lässt sich in eine Warteschlange stellen.',
  },
  learning: {
    term: 'Ersparnis durch Übung',
    text: 'Je mehr Autos eines Modells Sie bauen, desto schneller und billiger wird jedes weitere. Ein neuer Motor oder ein neues Fahrgestell kostet einen Teil dieser Übung.',
  },
  bulkDiscount: {
    term: 'Mengenrabatt im Einkauf',
    text: 'Wer viele Autos pro Quartal baut, bekommt Stahl, Gummi und Teile billiger. Der Rabatt beginnt ab etwa 150 Autos pro Quartal.',
  },
  facelift: {
    term: 'Überarbeitung',
    text: 'Frischt ein bestehendes Modell mit neuer Technik auf. Das bisherige Auto wird solange weiter gebaut und verkauft, einige Kunden warten aber auf das neue.',
  },
  approval: {
    term: 'Zulassung',
    text: 'Ob Ihr Auto die Gesetze einer Region erfüllt. Gelb kostet eine Abgabe pro Auto, Rot verbietet den Verkauf.',
  },
  qa: {
    term: 'Qualitätsprüfung',
    text: 'Mehr Prüfung kostet pro Auto etwas mehr, senkt aber Garantiefälle und Rückrufe.',
  },
  brandImage: {
    term: 'Markenbild',
    text: 'Wie Kunden über Ihre Marke denken. Je nach Kundengruppe zählen Ansehen, Sportlichkeit, Zuverlässigkeit oder Fortschritt.',
  },
  platform: {
    term: 'Gleichteile',
    text: 'Teilen sich mehrere Modelle Motor, Getriebe oder Fahrgestell, wird die Entwicklung billiger.',
  },
  forecast: {
    term: 'Absatzvorschau',
    text: 'Schätzung für das kommende Quartal mit allen vorgemerkten Entscheidungen. Eine gute Vertriebsleitung macht sie genauer, Überraschungen bleiben möglich.',
  },
  crewMood: {
    term: 'Stimmung',
    text: 'Zufriedene Leute arbeiten sorgfältiger, bleiben länger und streiken seltener. Lohn, Arbeitszeit und Sozialleistungen bestimmen sie.',
  },
  crewRoutine: {
    term: 'Übung',
    text: 'Wie gut die Leute ihre Handgriffe beherrschen. Sie wächst mit der Zeit und sinkt, wenn viele Neue angelernt werden.',
  },
  receivables: {
    term: 'Offene Raten',
    text: 'Geld, das Käufer Ihnen noch schulden. Es fehlt in der Kasse, bis die Raten bezahlt sind.',
  },
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;
