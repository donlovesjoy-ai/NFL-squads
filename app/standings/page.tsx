import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { Nav } from '../components'
import SquadLogo from '../components/SquadLogo'

function pct(r:any){
  const games=(r.wins||0)+(r.losses||0)+(r.pushes||0)
  return games ? ((r.wins||0)+(r.pushes||0)*0.5)/games : 0
}

// Conservative mathematical qualification: a tie at the bracket boundary
// remains undecided because the season ATS tiebreaker can still change.
function qualifiedMatrices(rows:any[], games:any[], scheduleComplete:boolean){
  const qualified=new Map<number,'championship'|'consolation'>()
  if(!scheduleComplete || !rows.length)return qualified

  const bounds=rows.map((r:any)=>{
    const squad=r.squads
    const teamId=Number(squad?.nfl_team_id)
    const seasonGames=games.filter((g:any)=>
      Number(g.home_team_id)===teamId || Number(g.away_team_id)===teamId
    )
    const played=Number(r.wins||0)+Number(r.losses||0)+Number(r.pushes||0)
    const remaining=seasonGames.filter((g:any)=>String(g.status||'').toLowerCase()!=='final').length
    // Missing games or inconsistent records must not trigger premature qualification.
    const complete=seasonGames.length===14 && played+remaining===14
    const points=Number(r.wins||0)+Number(r.pushes||0)*0.5
    return {id:Number(squad?.id),division:Number(squad?.division),
      min:points,max:points+remaining,complete}
  })

  if(bounds.length!==16 || bounds.some(b=>!b.complete))return qualified

  for(const team of bounds){
    const rivals=bounds.filter(b=>b.division===team.division && b.id!==team.id)
    if(rivals.length!==3)continue
    // Two rivals cannot catch this team: guaranteed top two.
    if(rivals.filter(b=>b.max<team.min).length>=2){
      qualified.set(team.id,'championship')
    // Two rivals cannot be caught: guaranteed bottom two.
    }else if(rivals.filter(b=>b.min>team.max).length>=2){
      qualified.set(team.id,'consolation')
    }
  }
  return qualified
}

function signed(n:any){
  const x=Number(n||0)
  return x>0 ? `+${x}` : `${x}`
}

function squadNameParts(squadName:string,nflName?:string|null){
  const squadWords=String(squadName||'').trim().split(/\s+/).filter(Boolean)
  const nflWords=String(nflName||'').trim().split(/\s+/).filter(Boolean)

  let shared=0
  while(
    shared<squadWords.length &&
    shared<nflWords.length &&
    squadWords[shared].toLowerCase()===nflWords[shared].toLowerCase()
  ){
    shared++
  }

  if(shared>0 && shared<squadWords.length){
    return {
      area:squadWords.slice(0,shared).join(' '),
      nickname:squadWords.slice(shared).join(' ')
    }
  }

  if(squadWords.length<=1){
    return {area:squadWords[0]||'',nickname:'\u00a0'}
  }

  return {
    area:squadWords[0],
    nickname:squadWords.slice(1).join(' ')
  }
}

export default async function Standings(){
  const supabase=await createClient()
  const {data:{user}}=await supabase.auth.getUser()

  if(!user){
    redirect('/login')
  }

  const {data:profile}=await supabase
    .from('users')
    .select('role')
    .eq('id',user.id)
    .maybeSingle()

  const commissioner=profile?.role==='commissioner'

  const [
    {data},
    {data:names},
    {data:regularGames,error:regularGamesError},
    {data:playoffEntries,error:playoffEntriesError}
  ]=await Promise.all([
    supabase
      .from('standings')
      .select(`
        wins,
        losses,
        pushes,
        ats_margin,

        squads!inner(
          id,
          user_id,
          nfl_team_id,
          owner_name,
          squad_name,
          division,
          logo_path,

          nfl_teams(
            name,
            abbreviation
          )
        )
      `)
      .eq('season_year',2026),

    supabase
      .from('division_names')
      .select('division,division_name')
      .eq('season_year',2026)
      .order('division'),

    supabase
      .from('games')
      .select('id,home_team_id,away_team_id,nfl_week,status')
      .eq('season_year',2026)
      .gte('nfl_week',1)
      .lte('nfl_week',15),

    supabase
      .from('playoff_round_entries')
      .select('squad_id,bracket_type')
      .eq('season_year',2026)
      .eq('nfl_week',16)
  ])

  const qualified=qualifiedMatrices(
    (data||[]) as any[],
    (regularGames||[]) as any[],
    !regularGamesError && !!regularGames
  )

  // Once all 16 owners have played 14 regular-season games, standings
  // are FINAL. Resolve every division's two Championship and two Consolation
  // qualifiers, including ties resolved by ATS margin. The earlier clinch
  // calculation is intentionally conservative before the season ends.
  const seasonRows=(data||[]) as any[]
  const seasonFinished=seasonRows.length===16 &&
    seasonRows.every(r=>
      Number(r.wins||0)+Number(r.losses||0)+Number(r.pushes||0)===14
    ) &&
    [1,2,3,4].every(division=>
      seasonRows.filter(r=>Number(r.squads?.division)===division).length===4
    )

  if(seasonFinished){
    qualified.clear()
    for(const division of [1,2,3,4]){
      const ordered=seasonRows
        .filter(r=>Number(r.squads?.division)===division)
        .sort((a,b)=>
          pct(b)-pct(a) ||
          Number(b.ats_margin||0)-Number(a.ats_margin||0) ||
          Number(a.squads.id)-Number(b.squads.id)
        )
      ordered.forEach((row,index)=>
        qualified.set(Number(row.squads.id),
          index<2 ? 'championship' : 'consolation')
      )
    }
  }

  // Finalized playoff entries take precedence when the complete set is
  // available, ensuring Standings and Playoffs agree on every owner.
  const finalEntries=playoffEntries||[]
  const validFinalEntries=!playoffEntriesError &&
    finalEntries.length===16 &&
    new Set(finalEntries.map(entry=>Number(entry.squad_id))).size===16 &&
    finalEntries.filter(entry=>entry.bracket_type==='championship').length===8 &&
    finalEntries.filter(entry=>entry.bracket_type==='consolation').length===8

  if(validFinalEntries){
    qualified.clear()
    for(const entry of finalEntries){
      qualified.set(Number(entry.squad_id),
        entry.bracket_type as 'championship'|'consolation')
    }
  }

  const myRow:any=(data||[]).find((r:any)=>r.squads?.user_id===user.id)
  const myDivision=myRow?.squads?.division
  const divisionOrder=myDivision
    ? [myDivision,...[1,2,3,4].filter(d=>d!==myDivision)]
    : [1,2,3,4]

  const headCell={
    textAlign:'center' as const,
    padding:'7px 2px',
    whiteSpace:'nowrap' as const,
    fontSize:'0.79rem'
  }

  const bodyCell={
    textAlign:'center' as const,
    padding:'7px 2px',
    verticalAlign:'middle' as const,
    fontSize:'0.79rem'
  }

  return (
    <main className="wrap">
      <Nav commissioner={commissioner}/>

      <h1 style={{textAlign:'center'}}>Standings</h1>
      {divisionOrder.map(d=>{
        const title=(names||[]).find((x:any)=>x.division===d)?.division_name || `Division ${d}`
        const rows=(data||[])
          .filter((r:any)=>r.squads?.division===d)
          .sort((a:any,b:any)=>pct(b)-pct(a) || Number(b.ats_margin)-Number(a.ats_margin))

        return (
          <section
            className="card division"
            key={d}
            style={{textAlign:'center'}}
          >
            <h2 style={{textAlign:'center'}}>{title}</h2>

            {rows.length===0 ? (
              <p className="muted">No teams assigned yet.</p>
            ) : (
              <table
                style={{
                  width:'100%',
                  textAlign:'center',
                  borderCollapse:'separate',
                  borderSpacing:0,
                  tableLayout:'fixed'
                }}
              >
                <colgroup>
                  <col style={{width:'24%'}}/>
                  <col style={{width:'10%'}}/>
                  <col style={{width:'30%'}}/>
                  <col style={{width:'6%'}}/>
                  <col style={{width:'6%'}}/>
                  <col style={{width:'6%'}}/>
                  <col style={{width:'18%'}}/>
                </colgroup>

                <thead>
                  <tr>
                    <th style={headCell}>Owner</th>
                    <th style={headCell}></th>
                    <th style={headCell}>Team</th>
                    <th style={headCell}>W</th>
                    <th style={headCell}>L</th>
                    <th style={headCell}>T</th>
                    <th style={headCell}>ATS</th>
                  </tr>
                </thead>

                <tbody>
                  {rows.map((r:any,i:number)=>{
                    const isMe=r.squads?.user_id===user.id
                    const nflTeam=Array.isArray(r.squads?.nfl_teams)
                      ? r.squads.nfl_teams[0]
                      : r.squads?.nfl_teams
                    const name=squadNameParts(r.squads.squad_name,nflTeam?.name)
                    const rowCell=(position:'first'|'middle'|'last')=>({
                      ...bodyCell,
                      ...(isMe ? {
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
                      } : {})
                    })

                    return (
                      <tr key={i}>
                        <td
                          style={{
                            ...rowCell('first'),
                            whiteSpace:'normal',
                            lineHeight:1.15,
                            fontWeight:isMe ? 700 : 400
                          }}
                        >
                          {qualified.has(Number(r.squads.id)) && (
                            <span
                              title={qualified.get(Number(r.squads.id))==='championship'?'Championship matrix qualified':'Consolation matrix qualified'}
                              style={{fontWeight:900,color:qualified.get(Number(r.squads.id))==='championship'?'#16803c':'#c62828'}}
                            >* </span>
                          )}
                          {r.squads.owner_name || '—'}
                        </td>

                        <td style={{...rowCell('middle'),whiteSpace:'nowrap'}}>
                          <Link
                            href={`/squads/${r.squads.id}`}
                            style={{
                              display:'flex',
                              alignItems:'center',
                              justifyContent:'center',
                              color:'inherit',
                              textDecoration:'none'
                            }}
                          >
                            <SquadLogo
                              logoPath={r.squads.logo_path}
                              nflAbbreviation={nflTeam?.abbreviation}
                              squadName={r.squads.squad_name}
                              size={22}
                            />
                          </Link>
                        </td>

                        <td style={{...rowCell('middle'),whiteSpace:'normal',lineHeight:1.1}}>
                          <Link
                            href={`/squads/${r.squads.id}`}
                            style={{
                              display:'flex',
                              alignItems:'center',
                              justifyContent:'center',
                              color:'inherit',
                              textDecoration:'none'
                            }}
                          >
                            <b
                              style={{
                                lineHeight:1.05,
                                display:'flex',
                                flexDirection:'column',
                                alignItems:'center',
                                minWidth:0
                              }}
                            >
                              <span style={{display:'block',whiteSpace:'nowrap'}}>{name.area}</span>
                              <span style={{display:'block',whiteSpace:'nowrap'}}>{name.nickname}</span>
                            </b>
                          </Link>
                        </td>

                        <td style={{...rowCell('middle'),whiteSpace:'nowrap',fontWeight:700}}>{r.wins}</td>
                        <td style={{...rowCell('middle'),whiteSpace:'nowrap',fontWeight:700}}>{r.losses}</td>
                        <td style={{...rowCell('middle'),whiteSpace:'nowrap',fontWeight:700}}>{r.pushes}</td>
                        <td style={{...rowCell('last'),whiteSpace:'nowrap',fontWeight:700}}>{signed(r.ats_margin)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </section>
        )
      })}

      <div style={{textAlign:'center',fontSize:'0.8rem',margin:'16px auto 30px',lineHeight:1.8}}>
        <div><span style={{color:'#16803c',fontWeight:900}}>*</span> Championship Matrix Qualification</div>
        <div><span style={{color:'#c62828',fontWeight:900}}>*</span> Consolation Matrix Qualification</div>
      </div>
    </main>
  )
}
