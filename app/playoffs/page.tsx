import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { Nav } from '../components'
import SquadLogo from '../components/SquadLogo'
import RoundCarousel from './RoundCarousel'
import LiveRefresh from '../schedule/LiveRefresh'

function money(
  n:number
){
  if(n>0){
    return `+$${n}`
  }

  if(n<0){
    return `-$${Math.abs(n)}`
  }

  return '$0'
}

function playoffPayout(
  place:number
){
  const payouts:Record<number,number>={
    1:250,
    2:200,
    3:175,
    4:150,
    5:125,
    6:100,
    7:75,
    8:50,
    9:-50,
    10:-75,
    11:-100,
    12:-125,
    13:-150,
    14:-175,
    15:-200,
    16:-250
  }

  return payouts[place] ?? 0
}

function ordinal(
  n:number
){
  const mod100=
    n%100

  if(
    mod100>=11 &&
    mod100<=13
  ){
    return `${n}th`
  }

  switch(n%10){
    case 1:
      return `${n}st`

    case 2:
      return `${n}nd`

    case 3:
      return `${n}rd`

    default:
      return `${n}th`
  }
}

function signed(
  n:any
){
  if(
    n===null ||
    n===undefined
  ){
    return '—'
  }

  const x=
    Number(n)

  return x>0
    ? `+${x}`
    : `${x}`
}

function squadNameParts(fullName:any){
  const value=String(fullName||'').trim()
  const cities=['Los Angeles (N)','Los Angeles (A)','Los Angeles','San Francisco','New England','Tampa Bay','Kansas City','New York','Green Bay','New Orleans','Las Vegas']
  const city=cities.find(c=>value.startsWith(c+' '))
  if(city) return {city,nickname:value.slice(city.length+1)}
  const firstSpace=value.indexOf(' ')
  if(firstSpace<0) return {city:value,nickname:' '}
  return {city:value.slice(0,firstSpace),nickname:value.slice(firstSpace+1)}
}

function TwoLineSquadName({name}:{name:any}){
  const parts=squadNameParts(name)
  const lineStyle={display:'block' as const,whiteSpace:'nowrap' as const,lineHeight:1.14}
  return (
    <span style={{display:'flex',flexDirection:'column',alignItems:'center',minWidth:0,fontWeight:800,fontSize:'0.78rem'}}>
      <span style={lineStyle}>{parts.city}</span>
      <span style={lineStyle}>{parts.nickname}</span>
    </span>
  )
}

function resultStyle(
  result:any
){
  const r=
    String(
      result||''
    ).toUpperCase()

  if(r==='W'){
    return {
      label:'WIN',
      color:'green'
    }
  }

  if(r==='P'){
    return {
      label:'PUSH',
      color:'#1565c0'
    }
  }

  if(r==='L'){
    return {
      label:'LOSS',
      color:'red'
    }
  }

  return {
    label:'—',
    color:'inherit'
  }
}

function groupTitle(
  code:string
){
  switch(code){
    case '1-8':
      return 'Places 1–8'

    case '9-16':
      return 'Places 9–16'

    case '1-4':
      return 'Places 1–4'

    case '5-8':
      return 'Places 5–8'

    case '9-12':
      return 'Places 9–12'

    case '13-16':
      return 'Places 13–16'

    case '1-2':
      return 'SQUADS Bowl'

    case '3-4':
      return '3rd Place Game'

    case '5-6':
      return '5th Place Game'

    case '7-8':
      return '7th Place Game'

    case '9-10':
      return '9th Place Game'

    case '11-12':
      return '11th Place Game'

    case '13-14':
      return '13th Place Game'

    case '15-16':
      return '15th Place Game'

    default:
      return code
  }
}

export default async function Playoffs(){
  const supabase=
    await createClient()

  const {
    data:{
      user
    }
  }=
    await supabase.auth.getUser()

  if(!user){
    redirect('/login')
  }

  const {data:profile}=
    await supabase
      .from('users')
      .select('role')
      .eq(
        'id',
        user.id
      )
      .maybeSingle()

  const commissioner=
    profile?.role===
    'commissioner'

  const [
    {data:entries},
    {data:placements}
  ]=
    await Promise.all([

      supabase
        .from(
          'playoff_round_entries'
        )
        .select(`
          id,
          nfl_week,
          bracket_type,
          group_code,
          squad_id,
          result_code,
          game_total_prediction,
          actual_game_total,
          total_error,
          season_ats_margin,
          coin_toss_winner,
          group_rank,
          final_place,
          status,

          squads(
            id,
            squad_name,
            user_id,
            logo_path,
            nfl_team_id,

            nfl_teams(
              abbreviation
            )
          )
        `)
        .eq(
          'season_year',
          2026
        )
        .order(
          'nfl_week',
          {
            ascending:true
          }
        )
        .order(
          'bracket_type',
          {
            ascending:true
          }
        )
        .order(
          'group_code',
          {
            ascending:true
          }
        )
        .order(
          'group_rank',
          {
            ascending:true,
            nullsFirst:false
          }
        ),

      supabase
        .from(
          'final_placements'
        )
        .select(`
          final_place,
          payout,

          squads(
            id,
            squad_name,
            logo_path,

            nfl_teams(
              abbreviation
            )
          )
        `)
        .eq(
          'season_year',
          2026
        )
        .order(
          'final_place'
        )
    ])

  // Read live picks and scores instead of waiting for grading to refresh metrics.
  const roundRows=(entries||[]) as any[]
  const squadIds=[...new Set(roundRows.map(r=>Number(r.squad_id)))]
  const [{data:playoffGames},{data:playoffPicks}]=await Promise.all([
    supabase.from('games')
      .select('id,nfl_week,status,kickoff_time,home_team_id,away_team_id,home_score,away_score')
      .eq('season_year',2026).gte('nfl_week',16).lte('nfl_week',18),
    supabase.from('picks')
      .select('squad_id,game_id,result,is_missed,game_total_prediction')
      .in('squad_id',squadIds.length ? squadIds : [-1])
  ])
  const currentGames=(playoffGames||[]) as any[]
  const gamesByTeamWeek=new Map<string,any>()
  for(const g of currentGames){
    gamesByTeamWeek.set(`${g.home_team_id}:${g.nfl_week}`,g)
    gamesByTeamWeek.set(`${g.away_team_id}:${g.nfl_week}`,g)
  }
  const pickBySquadGame=new Map(
    ((playoffPicks||[]) as any[]).map(p=>[`${p.squad_id}:${p.game_id}`,p])
  )
  const now=Date.now()
  const refreshNeeded=currentGames.some(g=>{
    const status=String(g.status||'').toLowerCase()
    if(status==='live') return true
    if(status==='final') return false
    const kickoff=new Date(g.kickoff_time).getTime()
    return kickoff>=now-6*60*60*1000 && kickoff<=now+6*60*60*1000
  })
  const withCurrentGameMetrics=(r:any)=>{
    const game=gamesByTeamWeek.get(`${r.squads?.nfl_team_id}:${r.nfl_week}`)
    const final=String(game?.status||'').toLowerCase()==='final' &&
      game?.home_score!=null && game?.away_score!=null
    const started=game && (final ||
      String(game.status).toLowerCase()==='live' ||
      new Date(game.kickoff_time).getTime()<=now)
    const pick=game ? pickBySquadGame.get(`${r.squad_id}:${game.id}`) : null
    const actual=final ? Number(game.home_score)+Number(game.away_score) : null
    const prediction=pick?.game_total_prediction
    return {
      ...r,
      game_final:final,
      is_missed:pick?.is_missed===true,
      result_code:final ? String(pick?.result||r.result_code||'').toUpperCase() : null,
      game_total_prediction:started && prediction!=null
        ? Number(prediction) : (final ? r.game_total_prediction : null),
      total_error:final && prediction!=null && actual!==null
        ? Math.abs(Number(prediction)-actual)
        : (final && r.total_error!=null ? Math.abs(Number(r.total_error)) : null),
    }
  }
  const rows=roundRows.map(withCurrentGameMetrics)

  // Display mathematically clinched next-round positions before the
  // commissioner grades the entire week. This is presentation-only:
  // official ranks, payouts and playoff_round_entries remain untouched.
  const rowsWithClinched=[...rows]
  const nextGroup=(code:string,upper:boolean)=>{
    const groups:Record<string,[string,string]>={
      '1-8':['1-4','5-8'],
      '9-16':['9-12','13-16'],
      '1-4':['1-2','3-4'],
      '5-8':['5-6','7-8'],
      '9-12':['9-10','11-12'],
      '13-16':['13-14','15-16']
    }
    return groups[code]?.[upper ? 0 : 1] ?? null
  }
  for(const week of [16,17]){
    const weekRows=rowsWithClinched.filter(r=>Number(r.nfl_week)===week)
    const groupCodes=[...new Set(weekRows.map(r=>String(r.group_code)))]
    for(const code of groupCodes){
      const group=weekRows.filter(r=>r.group_code===code)
      const expected=week===16 ? 8 : 4
      if(group.length!==expected) continue
      const cutoff=expected/2
      // Missed picks rank behind played picks. Otherwise the ordering is
      // Win > Push > Loss, then smallest absolute total difference.
      const finished=(r:any)=>r.game_final===true &&
        (r.is_missed===true || (
          ['W','P','L'].includes(r.result_code) &&
          r.total_error!=null && Number.isFinite(Number(r.total_error))
        ))
      const compare=(a:any,b:any)=>{
        if(a.is_missed!==b.is_missed) return a.is_missed ? -1 : 1
        if(a.is_missed && b.is_missed) return 0
        const rank=(r:any)=>r.result_code==='W' ? 2 :
          r.result_code==='P' ? 1 : 0
        if(rank(a)!==rank(b)) return rank(a)>rank(b) ? 1 : -1
        const diffA=Math.abs(Number(a.total_error))
        const diffB=Math.abs(Number(b.total_error))
        return diffA<diffB ? 1 : diffA>diffB ? -1 : 0
      }
      for(const candidate of group){
        if(!finished(candidate)) continue
        // Exact ties are treated as unresolved because ATS and further
        // tiebreakers may still determine which side advances.
        const definiteAhead=group.filter(other=>
          other.squad_id!==candidate.squad_id &&
          finished(other) && compare(other,candidate)>0
        ).length
        const possibleAhead=group.filter(other=>
          other.squad_id!==candidate.squad_id &&
          (!finished(other) || compare(other,candidate)>=0)
        ).length
        const upper=possibleAhead<cutoff
          ? true
          : definiteAhead>=cutoff ? false : null
        if(upper===null) continue
        const destination=nextGroup(code,upper)
        if(!destination) continue
        // Match the Standings-page clinching indicators: green for the
        // upper placement half, red for the lower placement half.
        candidate.clinched_side=upper ? 'upper' : 'lower'
        if(rowsWithClinched.some(r=>
          Number(r.nfl_week)===week+1 &&
          Number(r.squad_id)===Number(candidate.squad_id)
        )) continue
        // Next-round preview entries must use that week's actual game
        // and pick data, just like rows already stored in the database.
        rowsWithClinched.push(withCurrentGameMetrics({
          ...candidate,
          id:`clinched-${week+1}-${candidate.squad_id}`,
          nfl_week:week+1,
          group_code:destination,
          // A new round starts without the prior week's clinching asterisk.
          clinched_side:null,
          status:'pending',
          group_rank:null,
          result_code:null,
          total_error:null,
          game_total_prediction:null,
          game_final:false,
          is_missed:false
        }))
      }
    }
  }

  const championship=
    rowsWithClinched.filter(
      (r:any)=>
        r.bracket_type===
        'championship'
    )

  const consolation=
    rowsWithClinched.filter(
      (r:any)=>
        r.bracket_type===
        'consolation'
    )

  const initialized=
    rows.length>0

  const myEntry=rows.find(
    (r:any)=>r.squads?.user_id===user.id
  )
  const mySquadId=myEntry
    ? Number(myEntry.squad_id)
    : null
  // Week 17 starts Monday Dec 28, 2026, and Week 18 starts
  // Monday Jan 4, 2027 (midnight Eastern). Open both matrices on the
  // current playoff week without moving users who swipe manually.
  const currentTime=Date.now()
  const defaultPlayoffIndex=
    currentTime>=Date.parse('2027-01-04T05:00:00Z') ? 2 :
    currentTime>=Date.parse('2026-12-28T05:00:00Z') ? 1 : 0

  // Match Standings: show the signed-in owner's matrix first.
  const ownConsolation=myEntry?.bracket_type==='consolation'

  return (
    <main className="wrap">
      <LiveRefresh enabled={refreshNeeded}/>

      <div
        className="top"
        style={{
          justifyContent:'center',
          textAlign:'center'
        }}
      >
        <div>
          <div className="big">
            NFL SQUADS
          </div>

          <div className="muted">
            2026 Playoffs
          </div>
        </div>
      </div>

      <Nav
        commissioner={
          commissioner
        }
      />

      {!initialized && (
        <>
          <PlayoffPlaceholder
            title="Consolation Matrix"
            subtitle="3rd & 4th place division squads"
            startPlace={9}
          />
          <PlayoffPlaceholder
            title="Championship Matrix"
            subtitle="1st & 2nd place division squads"
            startPlace={1}
          />
        </>
      )}

      {initialized && (
        <>
          {(ownConsolation
            ? [
                {title:'Consolation Matrix',subtitle:'Division 3rd & 4th Place Squads · Final Places 9–16',entries:consolation},
                {title:'Championship Matrix',subtitle:'Division 1st & 2nd Place Squads · Final Places 1–8',entries:championship}
              ]
            : [
                {title:'Championship Matrix',subtitle:'Division 1st & 2nd Place Squads · Final Places 1–8',entries:championship},
                {title:'Consolation Matrix',subtitle:'Division 3rd & 4th Place Squads · Final Places 9–16',entries:consolation}
              ]
          ).map(matrix=>(
            <BracketSection
              key={matrix.title}
              title={matrix.title}
              subtitle={matrix.subtitle}
              entries={matrix.entries}
              mySquadId={mySquadId}
              placements={(placements||[]) as any[]}
              startPlace={matrix.title==='Championship Matrix' ? 1 : 9}
              defaultPlayoffIndex={defaultPlayoffIndex}
            />
          ))}
        </>
      )}


    </main>
  )
}

function PlayoffPlaceholder({
  title,
  subtitle,
  startPlace
}:{
  title:string
  subtitle:string
  startPlace:number
}){
  const championship=
    startPlace===1

  const finalGames=
    championship
      ? [
          {
            label:'SQUADS Bowl',
            first:1,
            second:2
          },
          {
            label:'3rd Place Game',
            first:3,
            second:4
          },
          {
            label:'5th Place Game',
            first:5,
            second:6
          },
          {
            label:'7th Place Game',
            first:7,
            second:8
          }
        ]
      : [
          {
            label:'9th Place Game',
            first:9,
            second:10
          },
          {
            label:'11th Place Game',
            first:11,
            second:12
          },
          {
            label:'13th Place Game',
            first:13,
            second:14
          },
          {
            label:'15th Place Game',
            first:15,
            second:16
          }
        ]

  return (
    <section
      className="card"
      style={{
        paddingLeft:8,
        paddingRight:8
      }}
    >
      <div
        style={{
          textAlign:'center',
          marginBottom:18
        }}
      >
        <h2
          style={{
            marginBottom:4
          }}
        >
          {title}
        </h2>

        <div
          className="muted"
          style={{
            fontSize:'0.82rem'
          }}
        >
          {subtitle}
        </div>
      </div>

      <div
        style={{
          overflowX:'auto',
          WebkitOverflowScrolling:'touch',
          paddingBottom:8
        }}
      >
        <div
          style={{
            minWidth:980,
            display:'grid',
            gridTemplateColumns:
              '220px 50px 220px 50px 220px 50px 170px',
            alignItems:'stretch',
            gap:0
          }}
        >
          <PlaceholderHeader>
            Week 16
          </PlaceholderHeader>

          <div/>

          <PlaceholderHeader>
            Week 17
          </PlaceholderHeader>

          <div/>

          <PlaceholderHeader>
            Week 18
          </PlaceholderHeader>

          <div/>

          <PlaceholderHeader>
            Result
          </PlaceholderHeader>

          <PlaceholderColumn>
            <PlaceholderInfo>
              <b>
                8 Teams Ranked
              </b>

              <span>
                Pick result:
                Win, Push, Loss
              </span>

              <span>
                1st tiebreaker:
                Game Total
              </span>

              <span>
                2nd tiebreaker:
                Season ATS
              </span>
            </PlaceholderInfo>

            {Array.from(
              {
                length:8
              }
            ).map(
              (_,i)=>(
                <PlaceholderSlot
                  key={i}
                  label={`Squad ${i+1}`}
                />
              )
            )}
          </PlaceholderColumn>

          <ArrowColumn>
            →
          </ArrowColumn>

          <PlaceholderColumn>
            <PlaceholderInfo>
              <b>
                Top 4
              </b>

              <span>
                Advance to upper group
              </span>
            </PlaceholderInfo>

            {Array.from(
              {
                length:4
              }
            ).map(
              (_,i)=>(
                <PlaceholderSlot
                  key={`top-${i}`}
                  label={`Top ${i+1}`}
                />
              )
            )}

            <div
              style={{
                height:20
              }}
            />

            <PlaceholderInfo>
              <b>
                Bottom 4
              </b>

              <span>
                Advance to lower group
              </span>
            </PlaceholderInfo>

            {Array.from(
              {
                length:4
              }
            ).map(
              (_,i)=>(
                <PlaceholderSlot
                  key={`bottom-${i}`}
                  label={`Bottom ${i+1}`}
                />
              )
            )}
          </PlaceholderColumn>

          <ArrowColumn>
            →
          </ArrowColumn>

          <PlaceholderColumn>
            <PlaceholderInfo>
              <b>
                Rank Each Group
              </b>

              <span>
                Top 2 / Bottom 2
              </span>
            </PlaceholderInfo>

            {finalGames.map(
              game=>(
                <div
                  key={game.label}
                  style={{
                    border:
                      '1px solid rgba(120,120,120,0.3)',
                    borderRadius:10,
                    padding:10,
                    marginBottom:12,
                    textAlign:'center'
                  }}
                >
                  <div
                    style={{
                      fontWeight:900,
                      marginBottom:7
                    }}
                  >
                    {game.label}
                  </div>

                  <PlaceholderSlot
                    label="Squad"
                  />

                  <PlaceholderSlot
                    label="Squad"
                  />
                </div>
              )
            )}
          </PlaceholderColumn>

          <ArrowColumn>
            →
          </ArrowColumn>

          <PlaceholderColumn>
            {finalGames.map(
              game=>(
                <div
                  key={
                    `${game.first}-${game.second}`
                  }
                  style={{
                    minHeight:116,
                    display:'flex',
                    flexDirection:'column',
                    justifyContent:'center',
                    gap:8,
                    marginBottom:12
                  }}
                >
                  <ResultSlot
                    place={game.first}
                  />

                  <ResultSlot
                    place={game.second}
                  />
                </div>
              )
            )}
          </PlaceholderColumn>
        </div>
      </div>
    </section>
  )
}

function PlaceholderHeader({
  children
}:{
  children:React.ReactNode
}){
  return (
    <div
      style={{
        textAlign:'center',
        fontWeight:900,
        padding:'0 6px 10px',
        borderBottom:
          '2px solid rgba(120,120,120,0.4)'
      }}
    >
      {children}
    </div>
  )
}

function PlaceholderColumn({
  children
}:{
  children:React.ReactNode
}){
  return (
    <div
      style={{
        padding:'14px 8px'
      }}
    >
      {children}
    </div>
  )
}

function ArrowColumn({
  children
}:{
  children:React.ReactNode
}){
  return (
    <div
      style={{
        display:'flex',
        alignItems:'center',
        justifyContent:'center',
        fontSize:'1.7rem',
        fontWeight:900,
        opacity:0.45
      }}
    >
      {children}
    </div>
  )
}

function PlaceholderInfo({
  children
}:{
  children:React.ReactNode
}){
  return (
    <div
      style={{
        display:'grid',
        gap:4,
        textAlign:'center',
        fontSize:'0.76rem',
        lineHeight:1.35,
        padding:8,
        marginBottom:10,
        borderRadius:8,
        background:
          'rgba(120,120,120,0.08)'
      }}
    >
      {children}
    </div>
  )
}

function PlaceholderSlot({
  label
}:{
  label:string
}){
  return (
    <div
      style={{
        minHeight:34,
        borderBottom:
          '2px solid rgba(120,120,120,0.45)',
        display:'flex',
        alignItems:'center',
        justifyContent:'center',
        fontSize:'0.76rem',
        fontWeight:700,
        opacity:0.52,
        marginBottom:7
      }}
    >
      {label}
    </div>
  )
}

function ResultSlot({
  place
}:{
  place:number
}){
  return (
    <div
      style={{
        borderBottom:
          '2px solid rgba(120,120,120,0.5)',
        textAlign:'center',
        paddingBottom:5,
        fontWeight:900
      }}
    >
      {ordinal(place)}
      {' · '}
      {money(
        playoffPayout(
          place
        )
      )}
    </div>
  )
}

function BracketSection({
  title,
  subtitle,
  entries,
  mySquadId,
  placements,
  startPlace,
  defaultPlayoffIndex
}:{
  title:string
  subtitle:string
  entries:any[]
  mySquadId:number|null
  placements:any[]
  startPlace:number
  defaultPlayoffIndex:number
}){
  const weeks=[
    16,
    17,
    18
  ]

  return (
    <section
      className="card"
    >
      <div
        style={{
          textAlign:'center',
          marginBottom:18
        }}
      >
        <h2
          style={{
            marginBottom:5
          }}
        >
          {title}
        </h2>

        <div
          className="muted"
          style={{
            fontSize:'0.82rem'
          }}
        >
          {subtitle}
        </div>
      </div>

      <RoundCarousel labels={['Week 16','Week 17','Week 18','Payouts']} defaultIndex={defaultPlayoffIndex}>
      {weeks.map(
        week=>{

          const weekRows=
            entries.filter(
              (r:any)=>
                Number(
                  r.nfl_week
                )===week
            )

          // Render the complete playoff structure even before the prior
          // round has been graded. Team names appear only after advancement.
          const codesByWeek:Record<number,string[]>={
            16:[startPlace===1 ? '1-8' : '9-16'],
            17:startPlace===1 ? ['1-4','5-8'] : ['9-12','13-16'],
            18:startPlace===1
              ? ['1-2','3-4','5-6','7-8']
              : ['9-10','11-12','13-14','15-16']
          }
          const groups=codesByWeek[week]||[]

          return (
            <div
              key={week}
              style={{
                marginBottom:28
              }}
            >
              <div
                style={{
                  textAlign:'center',
                  fontWeight:900,
                  fontSize:'1rem',
                  marginBottom:10
                }}
              >
                Week {week}
              </div>

              {groups.map(
                code=>{

                  const expectedSize=week===16 ? 8 : week===17 ? 4 : 2
                  const group=weekRows.filter((r:any)=>r.group_code===code)
                  const allFinal=group.length===expectedSize &&
                    group.every((r:any)=>r.game_final===true)
                  // Mirror the playoff grading order. Finished groups get
                  // display ranks immediately, even before a grading pass
                  // stores group_rank in the database.
                  const groupRows=[...group].sort((a:any,b:any)=>{
                    if(allFinal){
                      if(a.group_rank!=null && b.group_rank!=null)
                        return Number(a.group_rank)-Number(b.group_rank)
                      if(Boolean(a.is_missed)!==Boolean(b.is_missed))
                        return a.is_missed ? 1 : -1
                      const resultRank=(r:any)=>r.result_code==='W' ? 3 :
                        r.result_code==='P' ? 2 :
                        r.result_code==='L' ? 1 : 0
                      const resultDiff=resultRank(b)-resultRank(a)
                      if(resultDiff!==0) return resultDiff
                      const aError=a.total_error==null ? Number.POSITIVE_INFINITY :
                        Math.abs(Number(a.total_error))
                      const bError=b.total_error==null ? Number.POSITIVE_INFINITY :
                        Math.abs(Number(b.total_error))
                      if(aError!==bError) return aError-bError
                      const atsDiff=Number(b.season_ats_margin??0)-Number(a.season_ats_margin??0)
                      if(atsDiff!==0) return atsDiff
                      if(Boolean(a.coin_toss_winner)!==Boolean(b.coin_toss_winner))
                        return a.coin_toss_winner ? -1 : 1
                      return Number(a.squad_id)-Number(b.squad_id)
                    }
                    // Active group: wins, unfinished games, losses; within a
                    // completed-result tier, smaller difference appears first.
                    const tier=(r:any)=>r.result_code==='W' ? 0 :
                      r.result_code==='L' ? 2 : 1
                    const tierDifference=tier(a)-tier(b)
                    if(tierDifference!==0) return tierDifference
                    const aDiff=a.total_error==null ? Number.POSITIVE_INFINITY :
                      Math.abs(Number(a.total_error))
                    const bDiff=b.total_error==null ? Number.POSITIVE_INFINITY :
                      Math.abs(Number(b.total_error))
                    return aDiff-bDiff || Number(a.squad_id)-Number(b.squad_id)
                  }).map((r:any,index:number)=>({
                    ...r,
                    display_rank:allFinal ? (r.group_rank ?? index+1) : null
                  }))

                  return (
                    <GroupCard
                      key={code}
                      title={
                        groupTitle(
                          code
                        )
                      }
                      rows={
                        groupRows
                      }
                      mySquadId={mySquadId}
                      expectedSize={expectedSize}
                      allFinal={allFinal}
                    />
                  )
                }
              )}
            </div>
          )
        }
      )}
      <PayoutSlide placements={placements} startPlace={startPlace}/>
      </RoundCarousel>
    </section>
  )
}

function PayoutSlide({
  placements,
  startPlace
}:{
  placements:any[]
  startPlace:number
}){
  const places=Array.from({length:8},(_,i)=>startPlace+i)
  return (
    <div style={{paddingBottom:16,minWidth:0}}>
      <h3 style={{textAlign:'center',margin:'3px 0 6px'}}>Final Placements & Payouts</h3>
      <p className="muted" style={{textAlign:'center',fontSize:'0.78rem',margin:'0 0 14px'}}>
        Final standings appear here as the playoff rounds are completed.
      </p>
      <div style={{overflowX:'auto'}}>
        <table style={{
          width:'100%',tableLayout:'fixed',textAlign:'center',
          borderCollapse:'collapse',fontSize:'0.83rem'
        }}>
          <colgroup>
            <col style={{width:'22%'}}/>
            <col style={{width:'53%'}}/>
            <col style={{width:'25%'}}/>
          </colgroup>
          <thead>
            <tr>
              <th style={{padding:'9px 4px',textAlign:'center',verticalAlign:'middle'}}>Place</th>
              <th style={{padding:'9px 4px',textAlign:'center',verticalAlign:'middle'}}>Squad</th>
              <th style={{padding:'9px 4px',textAlign:'center',verticalAlign:'middle'}}>Payout</th>
            </tr>
          </thead>
          <tbody>
            {places.map(place=>{
              const p=placements.find((row:any)=>Number(row.final_place)===place)
              return (
                <tr key={place} style={{borderTop:'1px solid rgba(120,120,120,0.18)'}}>
                  <td style={{padding:'10px 4px',fontWeight:900,textAlign:'center',verticalAlign:'middle'}}>{ordinal(place)}</td>
                  <td style={{padding:'10px 4px',textAlign:'center',verticalAlign:'middle'}}>
                    {p?.squads?.id ? (
                      <Link
                        href={`/squads/${p.squads.id}`}
                        style={{
                          display:'flex',alignItems:'center',justifyContent:'center',
                          gap:6,textDecoration:'none',color:'inherit'
                        }}
                      >
                        <SquadLogo
                          logoPath={p.squads.logo_path}
                          nflAbbreviation={p.squads.nfl_teams?.abbreviation}
                          squadName={p.squads.squad_name}
                          size={22}
                        />
                        <TwoLineSquadName name={p.squads.squad_name}/>
                      </Link>
                    ) : null}
                  </td>
                  <td style={{padding:'10px 4px',fontWeight:900,textAlign:'center',verticalAlign:'middle',fontVariantNumeric:'tabular-nums'}}>
                    {money(playoffPayout(place))}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function GroupCard({
  title,
  rows,
  mySquadId,
  expectedSize,
  allFinal
}:{
  title:string
  rows:any[]
  mySquadId:number|null
  expectedSize:number
  allFinal:boolean
}){
  return (
    <div
      style={{
        border:
          '1px solid rgba(120,120,120,0.25)',
        borderRadius:10,
        overflow:'hidden',
        marginBottom:14
      }}
    >
      <div
        style={{
          textAlign:'center',
          fontWeight:900,
          padding:'9px 8px',
          borderBottom:
            '1px solid rgba(120,120,120,0.2)'
        }}
      >
        {title}
      </div>

      <div
        style={{
          overflowX:'auto'
        }}
      >
        <table
          style={{
            width:'100%',
            textAlign:'center',
            tableLayout:'fixed',
            borderCollapse:'separate',
            borderSpacing:0,
            fontSize:'0.78rem'
          }}
        >
          <colgroup>
            <col style={{width:'10%'}}/>
            <col style={{width:'43%'}}/>
            <col style={{width:'17%'}}/>
            <col style={{width:'15%'}}/>
            <col style={{width:'15%'}}/>
          </colgroup>
          <thead>
            <tr>
              <th style={{padding:'10px 4px',textAlign:'center',verticalAlign:'middle'}}>Rank</th>
              <th style={{padding:'10px 4px',textAlign:'center',verticalAlign:'middle'}}>Squad</th>
              <th style={{padding:'10px 4px',textAlign:'center',verticalAlign:'middle'}}>Result</th>
              <th style={{padding:'10px 4px',textAlign:'center',verticalAlign:'middle'}}>Total</th>
              <th style={{padding:'10px 4px',textAlign:'center',verticalAlign:'middle'}}>Diff</th>
            </tr>
          </thead>

          <tbody>
            {rows.map(
              (r:any)=>{

                const result=
                  resultStyle(
                    r.result_code
                  )
                const isMe=Number(r.squad_id)===mySquadId
                const cellOutline=(position:'first'|'middle'|'last')=>
                  isMe ? {
                    borderTop:'2px solid #111',
                    borderBottom:'2px solid #111',
                    ...(position==='first' ? {
                      borderLeft:'2px solid #111',
                      borderTopLeftRadius:10,
                      borderBottomLeftRadius:10
                    } : {}),
                    ...(position==='last' ? {
                      borderRight:'2px solid #111',
                      borderTopRightRadius:10,
                      borderBottomRightRadius:10
                    } : {})
                  } : {}

                return (
                  <tr
                    key={r.id}
                  >
                    <td
                      style={{
                        fontWeight:900,
                        textAlign:'center',
                        verticalAlign:'middle',
                        ...cellOutline('first')
                      }}
                    >
                      {allFinal ? (r.display_rank ?? '—') : '—'}
                    </td>

                    <td style={{...cellOutline('middle'),padding:'9px 4px',textAlign:'center',verticalAlign:'middle'}}>
                      <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:7}}>
                        <SquadLogo
                          logoPath={r.squads?.logo_path}
                          nflAbbreviation={r.squads?.nfl_teams?.abbreviation}
                          squadName={r.squads?.squad_name}
                          size={22}
                        />
                        {r.clinched_side && (
                          <span
                            title={r.clinched_side==='upper'
                              ? 'Clinched upper placement group'
                              : 'Clinched lower placement group'}
                            aria-label={r.clinched_side==='upper'
                              ? 'Clinched upper placement group'
                              : 'Clinched lower placement group'}
                            style={{
                              fontWeight:900,
                              color:r.clinched_side==='upper' ? '#16803c' : '#c62828',
                              flexShrink:0
                            }}
                          >*</span>
                        )}
                        <Link
                          href={`/squads/${r.squad_id}`}
                          aria-label={`View ${r.squads?.squad_name || 'squad'} team page`}
                          style={{
                            color:'inherit',
                            textDecoration:'none',
                            display:'inline-flex',
                            alignItems:'center',
                            borderRadius:5
                          }}
                        >
                          <TwoLineSquadName name={r.squads?.squad_name}/>
                        </Link>
                      </div>
                    </td>

                    <td
                      style={{
                        color:
                          result.color,
                        fontWeight:900,
                        textAlign:'center',
                        verticalAlign:'middle',
                        ...cellOutline('middle')
                      }}
                    >
                      {result.label}
                    </td>

                    <td style={{...cellOutline('middle'),textAlign:'center',verticalAlign:'middle',fontVariantNumeric:'tabular-nums'}}>
                      {
                        r.game_total_prediction
                        ?? '—'
                      }
                    </td>

                    <td style={{...cellOutline('last'),textAlign:'center',verticalAlign:'middle',fontVariantNumeric:'tabular-nums'}}>
                      {
                        r.total_error==null ? '—' : Math.abs(Number(r.total_error))
                      }
                    </td>
                  </tr>
                )
              }
            )}
            {Array.from({length:Math.max(0,expectedSize-rows.length)},(_,index)=>(
              <tr key={`pending-${index}`} style={{height:43}}>
                <td style={{textAlign:'center',opacity:0.3}}>—</td>
                <td style={{textAlign:'center'}}></td>
                <td style={{textAlign:'center'}}></td>
                <td style={{textAlign:'center'}}></td>
                <td style={{textAlign:'center'}}></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {rows.some(
        (r:any)=>
          r.status===
          'needs_tiebreaker'
      ) && (
        <div
          className="status"
          style={{
            textAlign:'center',
            margin:10
          }}
        >
          Exact tie remains after all
          three playoff ranking criteria.
        </div>
      )}
    </div>
  )
}