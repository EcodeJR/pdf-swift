import ReactGA from 'react-ga4';
import {hasConsent} from './consent';
const id=process.env.REACT_APP_GA_MEASUREMENT_ID;
let initialized=false;
export const initGA=()=>{if(id&&hasConsent()&&!initialized){ReactGA.initialize(id);initialized=true;}};
export const logPageView=path=>{if(id&&hasConsent()){initGA();ReactGA.send({hitType:'pageview',page:path.split('?')[0]});}};
// Filenames, document content, and URL query strings are intentionally excluded.
export const logEvent=(category,action,_label,value)=>{if(id&&hasConsent()){initGA();ReactGA.event({category,action,value});}};
const analytics={initGA,logPageView,logEvent};
export default analytics;
