import { liveSources as endpoints } from "./game";
export { endpoints };
export type Endpoint = typeof endpoints[number];
export const paths: Record<Endpoint,string> = {header:'Header',boxscore:'BoxScore',playbyplay:'PlaybyPlay',points:'Points',evolution:'Evolution',comparison:'Comparison',shootinggraphic:'ShootingGraphic'};
export type Player = {id:string;name:string;number:string;minutes:string;starter:boolean;playing:boolean;points:number;rebounds:number;offRebounds:number;defRebounds:number;assists:number;steals:number;blocks:number;blocksAgainst:number;turnovers:number;foulsCommitted:number;foulsDrawn:number;pir:number;plusMinus:number|null;two:string;three:string;ft:string};
export type TeamBox = {name:string;players:Player[];totals:Player;quarters:Record<string,number>};
export type Play = {id:string;order:number;period:string;clock:string;team:string;player:string;playerId:string;description:string;type:string;score:[number,number]|null};
export type Header = {home:string;away:string;homeCode:string;awayCode:string;tvCodes:[string,string];score:[number,number];period:string;clock:string;elapsed:string;live:boolean;venue:string;round:string;date:string;competition:string;phase:string;hour:string;coaches:[string,string];referees:string[];attendance:number|null;fouls:[number|null,number|null];timeouts:[number|null,number|null]};
export type Shot = {id:string;team:string;player:string;action:string;x:number|null;y:number|null;minute:number;clock:string;points:number;fastBreak?:boolean;secondChance?:boolean;offTurnover?:boolean};
export type Comparison = {label:string;home:number;away:number}[];
export type EndpointData = {header:Header;boxscore:TeamBox[];playbyplay:{plays:Play[];actualPeriod:number;ended:boolean};points:Shot[];evolution:{minutes:number[];home:number[];away:number[]};comparison:Comparison;shootinggraphic:Comparison};
/** One check of an endpoint, for the Source health history: what it found and when (ISO). */
export type SourceCheck = {outcome:'changed'|'unchanged'|'empty'|'error'|'blocked';at:string};
/** The latest RECENT_CHECKS checks are kept per endpoint, so an update stays bounded. */
export const RECENT_CHECKS = 30;
/** failures: failed checks in a row; ms: the latest response time (live only); total and failed: checks since the server started, failed being empty, error, or blocked; recent: the latest checks, oldest first. */
export type SourceState = {status:'waiting'|'ok'|'empty'|'error'|'blocked';checkedAt:string|null;validAt:string|null;changedAt:string|null;error:string|null;httpStatus:number|null;failures:number;nextCheckAt:string|null;ms:number|null;total:number;failed:number;recent:SourceCheck[]};
/** Scheduled start and the time polling opens (ISO, UTC); `opensAt` is the start minus the opening lead. */
/** home/away: club codes from the season schedule, when it lists both; tvCodes and names: the season's display codes and team names likewise; capacity: the venue's seats, when listed; round and venue: the round number and venue name, when listed; crests: home then away crest image URLs from the season's clubs list (absolute https, or "" for a side without one), only when at least one side has one. */
export type GameSchedule = {start:string;opensAt:string;home?:string;away?:string;tvCodes?:[string,string];names?:[string,string];capacity?:number;round?:number;venue?:string;crests?:[string,string];shortNames?:[string,string]};
/** What has been read for one confirmed result ("91-89"): the detail feeds, the attempts so far and when to try again (epoch ms). */
export type FinalCapture = {result:string;sources:Endpoint[];attempts:number;retryAt:number};
export type GameState = {capture?:FinalCapture;schedule?:GameSchedule;key:string;season:string;game:string;mode:GameMode;revision:number;sourceTime:string;phase:'waiting'|'pregame'|'in-progress'|'finalizing'|'final';sources:Record<Endpoint,SourceState>;data:Partial<EndpointData>;halted:boolean};
export type GameMode = 'live'|'playback';
/** Where a live game is in collection, separate from its feed phase: not open yet, polled, due without a slot, done after its correction window, or stopped at its maximum tracking time. */
export type CollectionState = 'scheduled'|'collecting'|'excluded'|'finished'|'expired';
export type RecordingEvent = {at:number;endpoint:Endpoint;httpStatus:number;error?:string;data?:unknown};
export const emptySource = ():SourceState => ({status:'waiting',checkedAt:null,validAt:null,changedAt:null,error:null,httpStatus:null,failures:0,nextCheckAt:null,ms:null,total:0,failed:0,recent:[]});
export const periodLabel = (n:number) => n <= 4 ? `Q${n}` : `OT${n-4}`;
