// Instagram, X and Facebook don't tell us how many followers an account has.
// So for these three we also keep a short list of official and news accounts we trust.
// X gives a handle (@BBCSport); Instagram gives the display name (BBC SPORT). Both become "bbcsport".

const KNOWN = new Set(`
  icc bcci iplt20 indianpremierleague indiancricketteam espncricinfo cricbuzz cricketcomau englandcricket thebarmyarmy blackcaps
  proteasmencsa cricketsouthafrica therealpcb officialslc bbl wbbl thenationalcricketleague skycricket skysportscricket bbctms wisdencricket starsportsindia
  fifa fifaworldcup uefa championsleague premierleague laliga seriea bundesliga nba wnba espn nfl mlb formula1 f1 atptour wta wimbledon olympics
  bbcsport abcsport skysports skysportsnews theathletic bleacherreport guardiansport
  bbc bbcnews bbcworld bbcbreaking cnn cnnbrk reuters ap apnews theassociatedpress afp aljazeera ajenglish nytimes thenewyorktimes washingtonpost guardian theguardian
  wsj wallstreetjournal thewallstreetjournal ft financialtimes theeconomist bloomberg business forbes cnbc npr abcnews abc cbsnews nbcnews skynews dwnews france24en time
  ndtv thehindu the_hindu indianexpress theindianexpress htttweets hindustantimes timesofindia toi ani pti_news mint livemint
  nasa esa who un unitednations unfccc unep natgeo nationalgeographic nature newscientist sciam scientificamerican mitengineering mit techreview
  billboard rollingstone pitchfork spotify applemusic nme mtv vevo tseries tseriesofficial saregama sonymusicindia zeemusiccompany universalmusicindia bbcradio1 grammys recordingacademy
  variety thehollywoodreporter hollywoodreporter imdb netflix a24 marvelstudios ign gamespot playstation xbox nintendo steam rockstargames eurogamer
  techcrunch wired verge theverge arstechnica openai anthropicai googledeepmind googleai googleresearch microsoft nvidia huggingface bostondynamics ycombinator
`.split(/\s+/).filter(Boolean).map(plain));

function plain(name: string) {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export const isKnown = (creator: string | null | undefined) => !!creator && KNOWN.has(plain(creator));
