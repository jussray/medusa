import {useState} from 'react';
import {ScrollView,View,Text,TextInput,Pressable,StyleSheet} from 'react-native';
import {classes,reviewStatus} from '../review.mjs';
type Stakes='routine'|'consequential'|'irreversible';
const initial={target:'',decider:'',scope:'',adversaryReview:'',stone:'',reversal:'',rebuttal:'',finalCut:'',custody:''};
type Field=keyof typeof initial;
export default function Home(){
 const [stakes,setStakes]=useState<Stakes>('routine'),[fields,setFields]=useState(initial),[findings,setFindings]=useState<Record<string,string>>({});
 const result=reviewStatus({...fields,stakes,findings});
 function field(key:Field,label:string){return <View key={key}><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={label} value={fields[key]} onChangeText={v=>setFields(f=>({...f,[key]:v}))} multiline maxLength={4000} style={s.input}/></View>;}
 return <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
 <Text style={s.title}>Scrutinize the decision</Text><Text style={s.copy}>Attack the plan, not the person. Record evidence and uncertainty. This offline worksheet does not run an AI review, verify your claims or authorize action. Do not enter secrets or other people's private information.</Text>
 {field('target','Target and version')}{field('decider','Decision owner')}{field('scope','Material in scope')}
 <Text style={s.label}>Stakes</Text><View style={s.row}>{(['routine','consequential','irreversible'] as Stakes[]).map(v=><Pressable accessibilityRole="button" accessibilityState={{selected:stakes===v}} key={v} onPress={()=>setStakes(v)} style={[s.button,stakes===v&&s.selected]}><Text style={s.label}>{v}</Text></Pressable>)}</View>
 <Text style={s.title}>Pass 1 · Ten review classes</Text>{classes.map(c=><View key={c}><Text style={s.label}>{c}</Text><TextInput accessibilityLabel={c} multiline maxLength={4000} value={findings[c]||''} onChangeText={v=>setFindings(f=>({...f,[c]:v}))} placeholder="Finding, consequence, evidence or unknown" placeholderTextColor="#777" style={s.input}/></View>)}
 {stakes!=='routine'&&<>{field('adversaryReview','Pass 2 · Misuse and fairness concerns')}{field('stone','Pass 3 · Critical assumption and evidence status')}{field('reversal','Evidence needed to reverse a hold')}{field('rebuttal','Pass 4 · Evidence-based rebuttal')}{field('finalCut','Pass 5 · Ranked unresolved findings')}</>}
 {stakes==='irreversible'&&field('custody','Custody and review audience')}
 <View style={s.panel}><Text style={s.label}>{result.status==='INCOMPLETE'?'Incomplete review':'Ready for manual review'}</Text><Text style={s.copy}>{result.missing.join(', ')||'Decision owner must independently review evidence and choose an advisory verdict.'}</Text><Text style={s.copy}>No authority granted.</Text></View>
 <Pressable accessibilityRole="button" onPress={()=>{setFields(initial);setFindings({});setStakes('routine');}} style={s.button}><Text style={s.label}>Clear worksheet</Text></Pressable>
 </ScrollView>;
}
const s=StyleSheet.create({page:{padding:20,gap:14,backgroundColor:'#10141a'},title:{color:'#f0f3f7',fontSize:22,fontWeight:'700'},copy:{color:'#c3ced8',fontSize:15,lineHeight:22},label:{color:'#f0f3f7',fontSize:15,fontWeight:'600'},input:{color:'#fff',minHeight:70,borderColor:'#647482',borderWidth:1,borderRadius:8,padding:10,marginTop:6,textAlignVertical:'top'},row:{flexDirection:'row',flexWrap:'wrap',gap:8},button:{padding:10,borderRadius:8,borderColor:'#647482',borderWidth:1},selected:{backgroundColor:'#254d55',borderColor:'#87c6c0'},panel:{padding:14,borderRadius:10,backgroundColor:'#1b2830',gap:8}});
