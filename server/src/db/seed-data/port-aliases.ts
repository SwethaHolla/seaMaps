export interface PortAliases {
  portName: string;
  aliases: string[];
}

// UN/LOCODE aliases for each seeded port; the seed also adds the uppercase port name.
export const PORT_ALIASES: PortAliases[] = [
  { portName: 'Rotterdam', aliases: ['NLRTM'] },
  { portName: 'Singapore', aliases: ['SGSIN'] },
  { portName: 'Hamburg', aliases: ['DEHAM'] },
  { portName: 'Antwerp', aliases: ['BEANR'] },
  { portName: 'Shanghai', aliases: ['CNSHA'] },
  { portName: 'Jebel Ali', aliases: ['AEJEA'] },
  { portName: 'Los Angeles', aliases: ['USLAX'] },
  { portName: 'Piraeus', aliases: ['GRPIR'] },
  { portName: 'Mumbai', aliases: ['INBOM', 'INNSA'] },
  { portName: 'Santos', aliases: ['BRSSZ'] },
];
