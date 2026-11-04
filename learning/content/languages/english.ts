import type { LanguageCourse, LanguageWeek } from "../../src/lib/languages/types";

type Pair = [string, string];
type WeekSeed = {
  week: number;
  title: string;
  goal: string;
  concepts: Pair[];
  examples: Pair[];
  practice: [Pair, Pair, Pair, Pair, Pair];
  assignment: LanguageWeek["assignment"];
  recovery: string;
};

const dayTitles = ["읽고 뜻 찾기", "듣고 소리 연결하기", "말로 주고받기", "내 글 초안 쓰기", "고쳐 쓰고 다시 말하기"];
const dailyMinutes = 35;
const routine = "누적 복습 5분 → 새 핵심어·기초 카드 8분 → 활동 17분 → 정답 대조·수정 5분";

const grammarSteps: { title: string; explanation: string; task: string }[] = [
  { title: "문장의 뼈대와 be 부정", explanation: "영어는 보통 주어(누구/무엇) + 동사(행동/상태) 순서다. I am a learner에서 I가 주어, am이 상태 동사다. 부정은 be 뒤에 not을 둔다: I am not Mina. You are not Mina도 같은 순서다. 부정이라고 am을 빼지 않는다.", task: "I am a learner와 You are a learner를 각각 '교사(teacher)는 아니다'라는 부정문으로 바꾼다." },
  { title: "관사·복수·there is/are", explanation: "처음 꺼내는 하나는 a/an, 서로 어느 것인지 아는 물건은 the로 가리킨다. There is a book. The book is blue.처럼 연결한다. 하나가 없으면 There isn't a book, 여러 개가 없으면 There aren't two books처럼 is/are 뒤를 부정한다.", task: "There is a chair를 two chairs로 바꾸고, There is a pen을 '펜이 없다'로 바꾼다." },
  { title: "현재형과 do/does 부정", explanation: "I study / She studies처럼 현재형의 모양은 주어에 따라 바뀐다. 부정은 I don't study / She doesn't study다. doesn't가 주어 표시를 맡으므로 뒤에는 studies가 아니라 study를 쓴다. don't는 do not, doesn't는 does not의 줄임말이다.", task: "I drink tea와 She drinks tea를 각각 부정문으로 바꾼다." },
  { title: "be 질문과 do/does 질문", explanation: "be 문장은 You are busy→Are you busy?처럼 순서를 바꾼다. 행동은 You study→Do you study?, She studies→Does she study?다. 의문사는 Where do you study?처럼 앞에 붙인다. be와 do를 한 질문에 겹쳐 Are you study?로 쓰지 않는다.", task: "You are at home과 He works on Mondays를 각각 질문으로 바꾼다." },
  { title: "조동사 can의 질문·부정", explanation: "조동사는 동사 앞에서 가능성·필요 같은 뜻을 더하는 말이다. can 뒤에는 동사 원형을 쓴다. She can read→Can she read?→She can't read처럼 can의 위치와 not으로 질문·부정을 만든다. do를 덧붙이지 않는다.", task: "She can write this message를 질문으로 한 번, 부정문으로 한 번 바꾼다." },
  { title: "현재진행형의 질문·부정", explanation: "be + 동사-ing가 지금 행동을 나타낸다. You are reading→Are you reading? / You aren't reading이다. be는 유지하고 질문이면 앞으로, 부정이면 뒤에 not을 둔다. 습관 I read every day와 지금 I am reading now를 시간 표현으로 구별한다.", task: "She is cooking now를 질문과 부정문으로 바꾸고 every day 습관 문장과 뜻을 비교한다." },
  { title: "수량과 셀 수 없는 명사", explanation: "sandwich는 one/two로 세지만 water는 보통 물 자체를 two waters로 세지 않는다. some water 또는 two glasses of water라고 한다. How many sandwiches?는 개수, How much water?는 양을 묻는다. 카페의 a tea는 한 잔이라는 문맥의 주문 표현이다.", task: "I need some milk를 우유의 양을 묻는 질문으로, I need three apples를 개수를 묻는 질문으로 바꾼다." },
  { title: "명령문과 위치 전치사", explanation: "전치사는 on/under/next to처럼 명사와 위치·시간 관계를 나타낸다. 안내는 Go straight처럼 동사부터, 하지 말라는 안내는 Don't turn left처럼 Don't + 원형으로 시작한다. at the café는 카페라는 지점, next to the café는 그 옆이다.", task: "Take the subway를 부정 안내로 바꾸고 The bank is next to the café의 두 장소를 바꿔 같은 위치 관계를 설명한다." },
  { title: "계획의 going to와 시간 전치사", explanation: "I am going to meet…는 계획, Are you going to meet…?는 계획 질문이다. 미래를 말해도 am/are/is를 빼지 않는다. on Sunday, at 14:00, in November처럼 시간 표현을 묶어 익힌다. 말할 때 I'm처럼 줄일 수 있다.", task: "You are going to study on Sunday를 질문으로, I am going to study at two를 부정문으로 바꾼다." },
  { title: "과거형·was/were·did", explanation: "상태의 과거는 I was / We were이며 질문은 Were you busy?다. 행동의 과거 질문·부정에는 did를 쓴다. She went→Did she go? / She didn't go처럼 본동사는 원형으로 돌아온다. I didn't went는 이 규칙을 두 번 적용한 오류다.", task: "She bought a ticket을 질문으로 바꾸고 We were busy를 부정문으로 바꾼다." },
  { title: "could·should로 요청과 제안", explanation: "Could you check it?은 정중한 요청이다. should + 원형은 하는 편이 좋겠다는 제안이다: We should check the ticket. should not/shouldn't는 하지 않는 편이 좋다는 뜻이다. must는 강한 필요·의무이므로 단순한 제안을 모두 must로 쓰지 않는다.", task: "Give me a receipt를 could 요청으로 바꾸고 We should wait를 부정 제안으로 바꾼다." },
  { title: "동사 뒤 to와 -ing", explanation: "want/would like 뒤에는 to + 원형을 써 I want to join / I'd like to join이라고 한다. enjoy 뒤에는 -ing를 써 I enjoy reading이라고 한다. 모든 동사가 같은 형태를 요구하지 않으므로 이번에는 want to / would like to / enjoy -ing 세 덩어리를 연습한다.", task: "I want to swim을 would like로 바꾸고, swim을 이용해 enjoy 문장을 하나 만든다." },
  { title: "절과 대명사 연결", explanation: "절은 누가/무엇이 + 무엇을 한다는 뼈대가 있는 문장 부분이다. The room is small, but it is quiet에는 절 두 개가 있다. it은 단수 대상, they/them은 복수 대상을 이어 주며 they는 주어, them은 행동을 받는 자리에 온다: The keys are new. They are in my bag. I need them.", task: "The books are here. Please return the books에서 반복 명사를 대명사로 바꾸고 The library is open의 library도 대명사로 바꾼다." },
  { title: "because와 예시 연결", explanation: "because 뒤에는 주어와 동사를 갖춘 이유를 둔다: I study here because it is quiet. For example은 새로운 예시 문장의 앞에서 쓸 수 있다. 이유와 예시를 구별하면 '조용하다'를 반복하는 대신 실제 읽은 시간·글을 보여 줄 수 있다.", task: "I walk to work. It is good for me를 because로 잇고 For example로 실제 행동 한 문장을 보탠다." },
  { title: "과거진행형과 끼어든 사건", explanation: "was/were + 동사-ing는 과거 특정 순간 진행 중이던 행동이다. I was eating dinner when my friend arrived는 저녁을 먹던 중 친구가 도착했다는 뜻이다. 긴 배경 행동에는 was eating, 끼어든 사건에는 arrived를 쓴다. when은 그때라는 시간 연결말이다.", task: "I waited at the café. My friend called를 '기다리던 중 전화했다'는 was -ing + when 문장으로 합치고 주어를 We로 바꿔 한 번 더 쓴다." },
  { title: "비교급과 최상급의 범위", explanation: "둘의 비교는 cheaper than, 셋 이상 중 가장 저렴한 것은 the cheapest라고 한다. good→better→the best처럼 형태가 달라지는 단어도 있다. 여기서는 A/B 비교에 집중하고, 가장 좋다고 말하려면 비교 범위가 무엇인지 먼저 정한다.", task: "Book A is easy. Book B is difficult를 Book B가 주어인 more difficult 비교로 바꾸고, 같은 사실을 Book A가 주어인 easy의 비교급 문장으로도 쓴다." },
  { title: "although와 however의 연결", explanation: "Although는 '~이지만'이라는 절을 붙인다: Although the book is long, it is interesting. However는 새 문장으로 다른 관점을 제시한다: The book is long. However, it is interesting. Although와 but을 같은 연결 자리에 겹치지 않는다.", task: "The session is short. It is useful를 although로 한 번, however로 한 번 연결한다." },
  { title: "that절로 내용 전달", explanation: "The notice says that the group is free에서 that 뒤의 완성된 절은 공지가 말하는 내용이다. 말과 짧은 글에서는 that을 생략할 수 있다. 질문 What time does it start?를 그대로 넣지 않고 The notice says it starts at seven처럼 진술 어순으로 전달한다.", task: "The meeting is online을 The email says로 전달하고 It ends at nine도 같은 틀로 한 번 쓴다." },
  { title: "현재완료의 질문·부정", explanation: "I have tried→Have you tried? / I haven't tried다. she는 has를 써 Has she visited…?라고 묻는다. ever는 경험 질문, never는 한 번도 없음, yet는 아직의 의미로 주로 부정·질문 끝에 쓴다. 이미 not 뜻인 never에 haven't를 다시 겹치지 않는다.", task: "I have visited Jeju를 Have you ever로 질문하고 I have lost my suitcase를 never로 부정한다." },
  { title: "관계절의 주어 확인", explanation: "a friend who likes films에서 who가 관계절의 주어이므로 뒤에 she를 다시 쓰지 않는다. a place where I read에서는 where가 장소를 연결하므로 I가 필요하다. The café serves tea→a café that serves tea처럼 명사와 행동을 연결한다.", task: "I have a neighbour. She tells funny stories를 who로 합치고 This is a library. It opens early를 that으로 합친다." },
  { title: "두 조건문의 형태 대조", explanation: "가능한 미래는 if + 현재형, will + 원형이다. 현실과 다른 상상은 if + 과거형, would + 원형이다. if절이 뒤에 와도 뜻은 같다: We'll have a picnic if the weather is clear. 가까운 미래 조건의 if절에 will을 습관적으로 넣지 않는다.", task: "If I have a day off(쉬는 날), I will go to the beach를 '쉬는 날이 있다면 해변에 갈 텐데'라는 had/would 상상으로 바꾸고, 원래 문장은 if절을 뒤로 옮긴다." },
  { title: "수동태의 주어와 be 일치", explanation: "Volunteers made the film→The film was made by volunteers다. 복수 대상은 The films were made처럼 were를 쓴다. 누가 했는지가 중요하지 않으면 by 부분을 생략할 수 있지만 원문에 없는 제작자를 만들지 않는다.", task: "Many people watched the film을 수동태로 바꾸고, 대상을 the two films로 바꿔 복수 수동태도 만든다." },
  { title: "구동사의 명사·대명사 자리", explanation: "look up a word / look a word up은 둘 다 가능하고 대명사는 look it up이다. find out that the café closes early는 알아낸 내용을 that절로 붙인다. run out of tea는 tea를 it으로 바꿔 run out of it이 된다. 뜻뿐 아니라 이 어순을 함께 기억한다.", task: "Look up these words를 대명사를 쓰는 문장으로 바꾸고 We ran out of eggs도 eggs를 대명사로 바꾼다." },
  { title: "의미를 먼저 고르는 문법 복습", explanation: "지금까지의 경험은 I've never visited…, 대상을 설명하려면 a place where…, 가능한 계획은 If…, I'll…로 고른다. 문법 구조의 수를 채우는 것보다 전달하려는 뜻과 시점에 맞추는 것이 우선이다. 초안에서 주어·동사·시간 표현을 표시해 확인한다.", task: "정원 방문 경험 질문을 Have you ever로 만들고, 내일 맑으면 방문한다는 if/will 계획도 만든다." },
];

const expressions: LanguageWeek["expressions"][number][] = [
  { phrase: "Nice to meet you.", meaning: "만나서 반가워요.", usage: "처음 인사한 뒤 쓰는 정해진 인사말입니다. 이미 아는 사람에게 다시 만났다면 Nice to see you가 자연스럽습니다.", example: "Hi, I'm Joon. Nice to meet you.", exampleMeaning: "안녕하세요, 준이에요. 만나서 반가워요." },
  { phrase: "Here you are.", meaning: "여기 있어요/받으세요.", usage: "물건을 상대에게 건넬 때 씁니다. 사람의 위치를 설명하는 말과 구별합니다.", example: "You need a pen? Here you are.", exampleMeaning: "펜이 필요해요? 여기 있어요." },
  { phrase: "on weekdays", meaning: "평일에", usage: "반복되는 월요일부터 금요일의 습관을 말할 때 씁니다.", example: "I read for ten minutes on weekdays.", exampleMeaning: "평일에는 10분 동안 읽어요." },
  { phrase: "Could you say that again?", meaning: "다시 말씀해 주시겠어요?", usage: "상대 말을 듣지 못했을 때 쓰는 정중한 반복 요청입니다.", example: "Could you say that again? I missed the time.", exampleMeaning: "다시 말씀해 주시겠어요? 시간을 못 들었어요." },
  { phrase: "give me a hand", meaning: "나를 도와주다", usage: "손을 달라는 문자 그대로의 뜻보다 일상적인 도움을 요청하는 표현입니다. 무엇을 도울지 with 뒤에 붙입니다.", example: "Could you give me a hand with this bag?", exampleMeaning: "이 가방 옮기는 것 좀 도와주시겠어요?" },
  { phrase: "at the moment", meaning: "지금/현재로서는", usage: "지금 하는 일이나 현재 상태를 말할 때 씁니다. 진행형과 자주 어울립니다.", example: "I'm reading a short story at the moment.", exampleMeaning: "지금 짧은 이야기를 읽고 있어요." },
  { phrase: "That will be all.", meaning: "이상이에요/더 필요한 건 없어요.", usage: "주문을 마칠 때 쓰는 정해진 표현입니다. 주문 품목을 말한 다음 붙입니다.", example: "A tea and a sandwich, please. That will be all.", exampleMeaning: "차 한 잔과 샌드위치 하나 주세요. 이상이에요." },
  { phrase: "on foot", meaning: "걸어서", usage: "이동 수단을 말할 때 by foot 대신 on foot을 씁니다.", example: "The library is ten minutes away on foot.", exampleMeaning: "도서관은 걸어서 10분 거리에 있어요." },
  { phrase: "That works for me.", meaning: "저는 그 일정/방법이 괜찮아요.", usage: "제안한 시각이나 방법이 자기에게 가능하다고 답할 때 씁니다. 기계가 작동한다는 뜻과 문맥을 구분합니다.", example: "Sunday at two? That works for me.", exampleMeaning: "일요일 2시요? 저는 괜찮아요." },
  { phrase: "have a good time", meaning: "즐거운 시간을 보내다", usage: "경험의 느낌을 말하거나 즐겁게 보내라고 인사할 때 씁니다. 과거는 had a good time입니다.", example: "We had a good time at the small museum.", exampleMeaning: "작은 박물관에서 즐거운 시간을 보냈어요." },
  { phrase: "I'm afraid…", meaning: "유감이지만…", usage: "안 좋은 정보나 어려움을 정중하게 전할 때 씁니다. 이 문맥에서는 무섭다는 뜻이 아닙니다.", example: "I'm afraid this charger doesn't work.", exampleMeaning: "유감이지만 이 충전기가 작동하지 않아요." },
  { phrase: "Maybe another time.", meaning: "다음 기회에요.", usage: "초대를 지금 수락하기 어려울 때 부드럽게 마무리합니다. 실제 새 일정이 확정된 표현은 아닙니다.", example: "I can't join you today. Maybe another time.", exampleMeaning: "오늘은 함께할 수 없어요. 다음 기회에요." },
  { phrase: "in other words", meaning: "다시 말해서", usage: "어려운 정보를 더 쉬운 표현으로 풀거나 핵심을 다시 정리할 때 씁니다.", example: "The library closes early. In other words, we need to go before five.", exampleMeaning: "도서관이 일찍 닫아요. 다시 말해 5시 전에 가야 해요." },
  { phrase: "get into the habit of", meaning: "~하는 습관을 들이다", usage: "뒤에 동사-ing를 붙여 반복하려는 행동을 말합니다.", example: "I'm getting into the habit of reading before breakfast.", exampleMeaning: "아침 식사 전에 읽는 습관을 들이고 있어요." },
  { phrase: "in the end", meaning: "결국", usage: "여러 사건을 거친 최종 결과를 말할 때 씁니다. 특정 위치의 끝은 at the end와 구별합니다.", example: "We missed the bus, but in the end we arrived on time.", exampleMeaning: "버스를 놓쳤지만 결국 제시간에 도착했어요." },
  { phrase: "worth a try", meaning: "한번 해 볼 만한", usage: "어떤 선택을 시도해 볼 가치가 있다고 말할 때 씁니다.", example: "The quieter café is worth a try.", exampleMeaning: "더 조용한 그 카페는 한번 가 볼 만해요." },
  { phrase: "on the other hand", meaning: "다른 한편으로는", usage: "앞서 말한 장점과 다른 측면을 비교할 때 씁니다. 관련 없는 주제를 갑자기 꺼낼 때 쓰지는 않습니다.", example: "Short sessions are easy to plan. On the other hand, long sessions allow deeper reading.", exampleMeaning: "짧은 학습은 계획하기 쉬워요. 다른 한편, 긴 학습은 더 깊이 읽게 해 줘요." },
  { phrase: "to sum up", meaning: "요약하면", usage: "앞에서 말한 핵심을 짧게 정리하며 끝맺을 때 씁니다.", example: "To sum up, the reading group is free, online and open to beginners.", exampleMeaning: "요약하면 그 독서 모임은 무료이고 온라인이며 초보자도 참여할 수 있어요." },
  { phrase: "give it a try", meaning: "한번 해 보다", usage: "처음 해 보는 활동을 시도할 때 씁니다. it이 가리키는 활동을 앞에서 밝힙니다.", example: "I've never tried camping, but I'd like to give it a try.", exampleMeaning: "캠핑은 해 본 적 없지만 한번 해 보고 싶어요." },
  { phrase: "feel at home", meaning: "편안하게 느끼다", usage: "자기 집이 아닌 장소에서도 마음이 편한 느낌을 말합니다.", example: "I feel at home in the café that has a small garden.", exampleMeaning: "작은 정원이 있는 카페에서 편안함을 느껴요." },
  { phrase: "it depends on", meaning: "~에 달려 있다", usage: "선택이 어떤 조건에 따라 바뀐다는 뜻입니다. on 뒤에 날씨·시간 같은 조건을 둡니다.", example: "Our picnic plan depends on the weather.", exampleMeaning: "우리 소풍 계획은 날씨에 달려 있어요." },
  { phrase: "keep an eye out for", meaning: "~을 눈여겨보다/찾아보다", usage: "보고 싶은 작품이나 정보를 놓치지 않도록 관심을 두는 상황에 씁니다.", example: "I'll keep an eye out for the short film at the festival.", exampleMeaning: "축제에서 그 단편 영화를 눈여겨볼게요." },
  { phrase: "What I mean is…", meaning: "제 말은…", usage: "앞선 말이 모호했거나 상대가 다른 뜻으로 이해했을 때 더 쉽게 다시 설명합니다.", example: "What I mean is, let's check the time before we go.", exampleMeaning: "제 말은 가기 전에 시간을 확인하자는 거예요." },
  { phrase: "little by little", meaning: "조금씩", usage: "한 번에 모두 바뀌는 대신 점차 달라지는 변화를 말할 때 씁니다.", example: "Little by little, I'm getting more comfortable telling my stories.", exampleMeaning: "조금씩 제 이야기를 하는 것이 더 편해지고 있어요." },
];

// 핵심어는 활용형 수를 늘리는 대신 기본형과 생활 영역을 기준으로 묶는다.
const wordBanks: Pair[][] = [
  [["hello", "인사 · 안녕하세요"], ["name", "명사 · 이름"], ["learner", "명사 · 학습자"], ["live", "동사 · 살다"], ["like", "동사 · 좋아하다"], ["spell", "동사 · 철자를 말하다"], ["I", "대명사 · 말하는 나, 항상 대문자"], ["you", "대명사 · 듣는 너/여러분"], ["am", "동사 · I와 쓰는 be 형태"], ["are", "동사 · you/we/they와 쓰는 be 형태"], ["friend", "명사 · 친구"], ["family", "명사 · 가족"], ["mother", "명사 · 어머니"], ["father", "명사 · 아버지"], ["sister", "명사 · 여자 형제"], ["brother", "명사 · 남자 형제"]],
  [["notebook", "공책"], ["desk", "책상"], ["table", "탁자"], ["bag", "가방"], ["on", "전치사 · ~위에"], ["under", "전치사 · ~아래에"], ["book", "책"], ["pen", "펜"], ["room", "방"], ["chair", "의자"], ["bed", "침대"], ["door", "문"], ["window", "창문"], ["kitchen", "주방"], ["blue", "형용사 · 파란"], ["green", "형용사 · 초록색의"]],
  [["get up", "일어나다"], ["usually", "부사 · 보통"], ["sometimes", "부사 · 가끔"], ["work", "동사 · 일하다"], ["after", "전치사 · ~후에"], ["dinner", "저녁 식사"], ["study", "공부하다 · studies/studied"], ["read", "읽다 · 현재와 과거의 철자가 같고 소리가 다름"], ["write", "쓰다 · 과거 wrote"], ["eat", "먹다 · 과거 ate"], ["drink", "마시다 · 과거 drank"], ["cook", "요리하다"], ["wash", "씻다"], ["sleep", "자다 · 과거 slept"], ["breakfast", "아침 식사"], ["lunch", "점심 식사"]],
  [["where", "어디"], ["when", "언제"], ["what", "무엇"], ["repeat", "반복하다"], ["please", "부탁할 때 붙이는 말"], ["Friday", "금요일"], ["who", "누구"], ["why", "왜"], ["how", "어떻게/어떤 상태로"], ["which", "어느 것"], ["whose", "누구의 것"], ["Monday", "월요일"], ["Tuesday", "화요일"], ["Wednesday", "수요일"], ["Thursday", "목요일"], ["question", "질문"]],
  [["can", "조동사 · 할 수 있다 / 부정 can't"], ["open", "열다 · open the door"], ["need", "필요하다"], ["help", "돕다"], ["form", "작성 양식"], ["yet", "부정문에서 아직"], ["have", "가지다/먹다 · has/had"], ["go", "가다 · 과거 went"], ["come", "오다 · 과거 came"], ["get", "얻다/받다 · 과거 got"], ["take", "가져가다/타다 · 과거 took"], ["give", "주다 · 과거 gave"], ["want", "원하다 · want to + 동사"], ["know", "알다 · 과거 knew"], ["understand", "이해하다 · 과거 understood"], ["learn", "배우다"]],
  [["now", "지금"], ["today", "오늘"], ["every day", "매일"], ["before", "~전에"], ["and", "그리고"], ["but", "하지만"], ["happy", "기쁜"], ["sad", "슬픈"], ["tired", "피곤한"], ["hungry", "배고픈"], ["thirsty", "목마른"], ["sick", "아픈"], ["well", "건강한/잘, 문맥에 따라"], ["ready", "준비된"], ["always", "항상"], ["often", "자주"]],
  [["menu", "메뉴"], ["sandwich", "샌드위치"], ["some", "약간의/얼마간의"], ["pound", "영국 통화 파운드"], ["for here", "매장에서 먹는 것으로"], ["to go", "가져가는 것으로"], ["water", "물"], ["tea", "차"], ["coffee", "커피"], ["milk", "우유"], ["rice", "쌀/밥"], ["bread", "빵 · 보통 셀 수 없는 명사"], ["egg", "달걀"], ["meat", "고기"], ["fish", "생선/물고기"], ["vegetable", "채소"]],
  [["straight", "곧장"], ["turn", "돌다"], ["left", "왼쪽"], ["right", "오른쪽"], ["next to", "바로 옆에"], ["opposite", "맞은편에"], ["bus", "버스"], ["train", "기차"], ["subway", "지하철"], ["station", "역"], ["stop", "정류장/멈추다"], ["ticket", "표"], ["street", "거리"], ["road", "도로"], ["near", "~근처에"], ["between", "~사이에"]],
  [["free", "시간이 있는/무료인"], ["meet", "만나다 · 과거 met"], ["plan", "계획/계획하다"], ["Saturday", "토요일"], ["Sunday", "일요일"], ["reschedule", "일정을 다시 잡다"], ["date", "날짜"], ["month", "달/월"], ["year", "해/년"], ["hour", "시간, 60분 단위"], ["minute", "분"], ["late", "늦은/늦게"], ["tomorrow", "내일"], ["weekend", "주말"], ["calendar", "달력"], ["reminder", "잊지 않도록 하는 알림"]],
  [["trip", "짧은 여행"], ["visit", "방문하다 · visited"], ["quiet", "조용한"], ["museum", "박물관"], ["yesterday", "어제"], ["last weekend", "지난 주말"], ["see", "보다 · saw/seen"], ["buy", "사다 · bought"], ["make", "만들다 · made"], ["find", "찾다 · found"], ["leave", "떠나다 · left"], ["arrive", "도착하다"], ["spend", "시간·돈을 쓰다 · spent"], ["enjoy", "즐기다 · enjoy + -ing"], ["last year", "작년"], ["remember", "기억하다"]],
  [["problem", "문제"], ["charger", "충전기"], ["charge", "충전하다"], ["receipt", "영수증"], ["check", "확인하다"], ["replacement", "교체품"], ["body", "몸"], ["head", "머리"], ["hand", "손"], ["leg", "다리"], ["foot", "발 · 복수 feet"], ["stomach", "배/위"], ["pain", "통증"], ["cold", "차가운/감기"], ["hot", "뜨거운/더운"], ["broken", "고장 난/부러진"]],
  [["join", "함께하다"], ["invite", "초대하다"], ["busy", "바쁜"], ["because", "~해서/왜냐하면"], ["sounds fun", "재미있겠다"], ["What about you?", "당신은 어때요?"], ["music", "음악"], ["movie", "영화"], ["game", "게임"], ["sport", "운동 경기"], ["hobby", "취미 · 복수 hobbies"], ["dance", "춤추다"], ["sing", "노래하다 · sang"], ["swim", "수영하다 · swam"], ["play", "놀이·경기를 하다/악기를 연주하다"], ["listen", "듣다 · listen to + 대상"]],
  [["notice", "안내문"], ["close", "동사 · 문을 닫다"], ["staff", "직원들"], ["return", "돌려주다/반납하다"], ["front desk", "안내 데스크"], ["main point", "요점"], ["in", "~안에"], ["out", "밖으로/밖에"], ["above", "~보다 위에"], ["below", "~보다 아래에"], ["inside", "안쪽에"], ["outside", "밖에/야외에서"], ["public", "공공의"], ["library", "도서관"], ["entrance", "입구"], ["exit", "출구"]],
  [["paragraph", "문단"], ["prefer", "더 좋아하다"], ["reason", "이유"], ["for example", "예를 들어"], ["routine", "반복하는 습관"], ["calmly", "차분하게"], ["shirt", "셔츠"], ["coat", "외투"], ["shoes", "신발 · 보통 복수로 씀"], ["trousers", "바지 · 보통 복수로 씀"], ["skirt", "치마"], ["dress", "원피스"], ["hat", "모자"], ["wear", "입다/착용하다 · wore/worn"], ["clean", "깨끗한/청소하다"], ["comfortable", "편안한"]],
  [["miss", "놓치다 · missed"], ["first", "먼저/첫째의"], ["then", "그다음"], ["finally", "마지막으로"], ["so", "그래서"], ["relieved", "안심한"], ["call", "전화하다/부르다"], ["wait", "기다리다"], ["happen", "일어나다/발생하다"], ["tell", "말해 주다 · told"], ["story", "이야기 · 복수 stories"], ["begin", "시작하다 · began"], ["end", "끝나다/끝"], ["suddenly", "갑자기"], ["nervous", "긴장한"], ["worried", "걱정하는"]],
  [["cheap", "저렴한 · cheaper/cheapest"], ["expensive", "비싼 · more/most expensive"], ["than", "~보다"], ["recommend", "추천하다"], ["per", "~당"], ["break", "휴식"], ["big", "큰 · bigger/biggest"], ["small", "작은"], ["long", "길거나 오랜"], ["short", "짧거나 키가 작은"], ["fast", "빠른/빠르게"], ["slow", "느린"], ["easy", "쉬운 · easier/easiest"], ["difficult", "어려운"], ["heavy", "무거운"], ["light", "가벼운/빛"]],
  [["opinion", "의견"], ["focus", "집중하다"], ["however", "하지만/다른 한편으로"], ["experience", "경험"], ["goal", "목표"], ["matter", "중요하다"], ["agree", "동의하다 · agree with + 사람"], ["disagree", "동의하지 않다"], ["important", "중요한"], ["useful", "유용한"], ["possible", "가능한"], ["fair", "공정한"], ["different", "다른"], ["similar", "비슷한"], ["choice", "선택"], ["example", "예"]],
  [["summary", "요약"], ["register", "신청하다"], ["by", "기한으로 ~까지"], ["organiser", "진행자"], ["convenient", "편리한"], ["source", "출처"], ["message", "메시지"], ["email", "이메일"], ["address", "주소"], ["phone", "전화/전화기"], ["number", "숫자/번호"], ["list", "목록"], ["link", "연결 링크"], ["group", "모임/집단"], ["member", "구성원"], ["together", "함께"]],
  [["ever", "지금까지 한 번이라도"], ["never", "한 번도 ~않다"], ["try", "시도하다 · tried"], ["tent", "텐트"], ["lake", "호수"], ["travel", "여행하다"], ["map", "지도"], ["mountain", "산"], ["river", "강"], ["forest", "숲"], ["island", "섬"], ["hotel", "호텔"], ["photo", "사진"], ["memory", "기억"], ["suitcase", "여행 가방"], ["camp", "야영하다/캠핑하다"]],
  [["describe", "묘사하다"], ["serve", "음식·음료를 제공하다"], ["herbal tea", "허브차"], ["quietly", "조용히"], ["film", "영화"], ["favourite", "가장 좋아하는"], ["person", "사람 · 복수 people"], ["neighbour", "이웃"], ["kind", "친절한"], ["friendly", "친근한"], ["funny", "웃긴"], ["young", "어린/젊은"], ["old", "나이 든/오래된"], ["beautiful", "아름다운"], ["interesting", "흥미로운"], ["peaceful", "평화로운"]],
  [["if", "만약 ~라면"], ["will", "~할 것이다 · 부정 won't"], ["would", "상상 조건에서 ~할 텐데"], ["clear", "날씨가 맑은"], ["picnic", "소풍"], ["beach", "해변"], ["weather", "날씨"], ["sunny", "햇빛이 밝은"], ["rainy", "비가 오는"], ["snowy", "눈이 오는"], ["windy", "바람 부는"], ["cloudy", "흐린"], ["warm", "따뜻한"], ["cool", "서늘한"], ["season", "계절"], ["umbrella", "우산"]],
  [["reviewer", "후기를 쓰는 사람/평자"], ["plot", "줄거리"], ["moving", "감동적인"], ["volunteer", "자원봉사자"], ["follow", "따라가다"], ["yet", "부정문에서 아직"], ["watch", "시간을 들여 보다/시청하다"], ["actor", "배우"], ["character", "등장인물"], ["scene", "장면"], ["sound", "소리"], ["screen", "화면"], ["exciting", "신나는/흥미진진한"], ["boring", "지루하게 하는"], ["popular", "인기 있는"], ["online", "온라인의/온라인으로"]],
  [["look up", "사전·자료에서 찾아보다"], ["find out", "알아내다"], ["run out of", "다 써서 떨어지다"], ["early", "이른/일찍"], ["mean", "뜻하다"], ["some more", "조금 더"], ["ask", "묻다/부탁하다"], ["answer", "답하다/답"], ["explain", "설명하다"], ["choose", "고르다 · chose/chosen"], ["change", "바꾸다/변하다"], ["bring", "가져오다 · brought"], ["carry", "운반하다 · carried"], ["put", "놓다 · 과거도 put"], ["turn on", "기기를 켜다"], ["turn off", "기기를 끄다"]],
  [["neighbourhood", "동네"], ["visitor", "방문객"], ["entry", "입장"], ["allowed", "허용된"], ["corner", "구석/한쪽 공간"], ["reflection", "배운 점과 어려움을 돌아보기"], ["garden", "정원"], ["plant", "식물/심다"], ["flower", "꽃"], ["tree", "나무"], ["grass", "풀/잔디"], ["sun", "태양"], ["leaf", "잎 · 복수 leaves"], ["animal", "동물"], ["dog", "개"], ["cat", "고양이"]],
];

// A foundation card teaches first; its quick check shows only the task and keeps the answer folded.
type Foundation = [title: string, explanation: string, check?: { prompt: string; answer: string }];

const foundations: Foundation[][] = [
  [
    ["처음 시작하는 속도와 고정 표현", "24주는 24개의 학습 단위다. 하루 35분을 넘겨 몰아서 하지 말고 기초가 낯설면 한 주를 실제 2주 이상에 나눠도 된다. 처음에는 오늘 익힐 글자 5–6개와 단어 4개만 고른다. 이름 철자 질문 How do you spell your name?과 인사 Nice to meet you는 이번에는 뜻과 소리를 통째로 쓰며, 모든 낱말의 문법을 지금 생성할 필요는 없다."],
    ["알파벳 A–M · 글자 이름과 모양", "대문자·소문자 짝과 이름: A a 에이, B b 비, C c 시, D d 디, E e 이, F f 에프, G g 지, H h 에이치, I i 아이, J j 제이, K k 케이, L l 엘, M m 엠. 한글은 기억을 돕는 임시 힌트이며 정확한 영어 소리 표기는 아니다. 영어 음성에 A, B, C처럼 쉼표를 넣어 5–6자씩 듣고 소문자를 쓴다.", { prompt: "표를 가리고 ① M의 소문자 ② b의 대문자를 쓴다.", answer: "M의 소문자 → m / b의 대문자 → B" }],
    ["알파벳 N–Z · 듣고 철자 말하기", "N n 엔, O o 오우, P p 피, Q q 큐, R r 아르, S s 에스, T t 티, U u 유, V v 브이, W w 더블유, X x 엑스, Y y 와이, Z z 제드/지. 앞 카드와 합쳐 26자다. b/d, p/q는 모양을 직접 써서 비교한다. 자기 이름을 대문자로 적고 철자를 하나씩 말한 뒤 영어 음성과 대조한다. 한 번에 26자 모두보다 하루 5–6자씩 나눠도 된다.", { prompt: "표를 가리고 ① q의 대문자 ② Y의 소문자를 쓴다.", answer: "q의 대문자 → Q / Y의 소문자 → y" }],
    ["글자 이름과 단어 속 소리", "모음 글자는 a/e/i/o/u이며 다른 글자는 보통 자음 글자로 부른다. 이름 A는 에이지만 cat(고양이)의 a는 같은 소리가 아니다. cat/bag(가방), bed(침대)/pen(펜), sit(앉다), dog(개), sun(태양)을 영어 음성으로 듣고 가운데 모음을 비교한다. b는 입술을 붙였다 떼는 소리, m은 입술을 붙이고 코로 울리는 소리, s는 이 사이로 공기를 보내는 소리다. b-a-g를 각각 이름 비-에이-지로 읽는 것이 아니라 bag의 소리를 이어 듣는다. 철자만으로 모든 발음을 예측할 수 없으므로 새 단어는 전체 소리도 함께 듣는다.", { prompt: "bag과 bed를 영어 음성으로 듣고 ① 첫 소리 ② 가운데 소리가 각각 같은지 다른지 표시한다.", answer: "첫 소리 → 같다 (둘 다 b) / 가운데 소리 → 다르다 (bag은 a, bed는 e 소리)" }],
    ["품사는 단어가 하는 일", "명사는 사람·물건·생각의 이름(name, book), 동사는 행동·상태(live, am), 형용사는 명사의 특징(blue: 파란), 부사는 행동의 방식·빈도(quietly: 조용히)다. 대명사는 이름 대신 쓰는 말(I, you), 전치사는 위치·시간 관계(in Seoul), 관사는 명사 앞에서 하나인지 이미 아는 것인지 나타내는 말(a, the)이다. 외울 이름보다 자리를 본다: a blue book은 '파란 책', read quietly는 '조용히 읽다'.", { prompt: "설명을 가리고 ① a blue book에서 명사의 특징을 나타내는 말 ② I live에서 행동을 나타내는 말을 고르고 품사 이름을 적는다.", answer: "특징 말 → blue (형용사) / 행동 말 → live (동사)" }],
    ["주어·동사·목적어·보어로 문장 만들기", "주어는 누구/무엇, 동사는 무엇을 하거나 어떤 상태인지다. 목적어는 행동의 대상이다: I like music에서 music이 좋아하는 대상이다. 보어는 주어의 정체·상태를 설명한다: I am a learner에서 a learner가 나를 설명한다. I live(나는 산다), I like music(나는 음악을 좋아한다), I am happy(나는 기쁘다) 세 틀을 비교한다. 한국어와 달리 행동의 대상은 보통 동사 뒤다. I am like tea처럼 두 틀을 섞지 않는다.", { prompt: "① '나는 차를 좋아한다' ② '너는 내 친구다'를 영어로 쓰고 목적어와 보어를 표시한다.", answer: "나는 차를 좋아한다 → I like tea (tea가 목적어) / 너는 내 친구다 → You are my friend (my friend가 보어)" }],
    ["말하는 사람과 be, my/your", "주격은 주어 자리에 쓰는 모양이다: I 나, you 너/여러분, he 그, she 그녀, it 사물·동물 등, we 우리, they 그들/그것들. I am, you/we/they are, he/she/it is로 짝짓는다. my는 나의, your는 너의/여러분의이며 뒤에 명사를 붙인다: my name, your name. I'm=I am, you're=you are, he's=he is, she's=she is다. 이름 대신 별명을 써도 된다.", { prompt: "Mina is a learner에서 ① Mina를 she로 ② 주어를 '우리'로 바꿔 쓴다.", answer: "she로 → She is a learner / 우리로 → We are learners (여럿이면 be는 are, 명사도 복수)" }],
  ],
  [
    ["주격·목적격·소유를 한 세트로", "나 I/me/my/mine, 너 you/you/your/yours, 그 he/him/his/his, 그녀 she/her/her/hers, 그것 it/it/its(독립 소유형은 이번 범위에서 쓰지 않음), 우리 we/us/our/ours, 그들 they/them/their/theirs 순서다. 첫 칸은 주어, 둘째는 동사·전치사 뒤 대상, 셋째는 명사 앞 소유한정사, 넷째는 명사 없이 쓰는 소유대명사다. She helps me(그녀가 나를 돕는다), I help her(내가 그녀를 돕는다), her bag(그녀의 가방), It is hers(그녀의 것이다)를 비교한다. 먼저 I/you와 내 물건으로 해 보고 다른 인칭으로 늘린다.", { prompt: "① I like he를 바르게 고친다. ② This is my bag을 mine으로 끝나는 문장으로 바꾼다.", answer: "첫 문장 → I like him (동사 뒤 대상 자리는 목적격) / 둘째 문장 → This bag is mine (mine은 뒤에 명사 없이 쓴다)" }],
    ["가깝고 먼 것·누구의 물건인지", "가까운 하나 this, 먼 하나 that, 가까운 여럿 these, 먼 여럿 those다. This is my pen / These are my pens처럼 수에 맞춘다. Mina's bag은 미나의 가방이다. apostrophe(작은 따옴표 모양) 뒤 s로 소유를 표시하며 복수의 s와 구별한다. Whose bag is this?는 누구 가방인지 묻는 고정 질문이다. 소유한정사 뒤에는 명사가 필요하고 mine은 그 자체로 쓴다. its는 그것의, it's는 it is의 줄임말이므로 구별한다.", { prompt: "① 멀리 있는 책 두 권을 가리키며 '저것들은 내 책이다'를 쓴다. ② Mina's pen의 Mina's를 대명사로 바꾼다.", answer: "저것들은 내 책이다 → Those are my books (먼 여럿은 those, be는 are) / 대명사로 → her pen" }],
    ["숫자 0–20 · 들은 개수 적기", "0 zero, 1 one, 2 two, 3 three, 4 four, 5 five, 6 six, 7 seven, 8 eight, 9 nine, 10 ten, 11 eleven, 12 twelve, 13 thirteen, 14 fourteen, 15 fifteen, 16 sixteen, 17 seventeen, 18 eighteen, 19 nineteen, 20 twenty. 0–10과 11–20을 나눠 영어 음성으로 듣고 숫자로 적는다. 물건 개수에 two pens처럼 연결한다.", { prompt: "표를 가리고 영어 음성으로 fourteen, eleven, seventeen을 들은 뒤 숫자로 적는다.", answer: "fourteen → 14 / eleven → 11 / seventeen → 17" }],
    ["십 단위와 비슷한 숫자 구별", "30 thirty, 40 forty, 50 fifty, 60 sixty, 70 seventy, 80 eighty, 90 ninety, 100 one hundred. 21은 twenty-one처럼 십과 일을 잇는다. 13/30, 14/40는 영어 음성을 번갈아 듣고 어느 숫자인지 고른 뒤 원문과 대조한다. 한글 발음만으로 구별했다고 판단하지 않는다.", { prompt: "표를 가리고 forty와 twenty-three를 숫자로 적는다.", answer: "forty → 40 / twenty-three → 23" }],
    ["복수·특징·방 위치", "보통 book→books, bus→buses, city→cities처럼 끝 모양에 따라 -s/-es 또는 y→ies가 붙는다. child→children, person→people, foot→feet는 따로 기억한다. 여러 개의 상태는 The books are blue다. 특징은 명사 앞 a blue notebook 또는 be 뒤 The notebook is blue에 온다. in the room은 방 안, on the desk는 책상 위, under the bed는 침대 아래다.", { prompt: "① a bag을 세 개로 바꾼다. ② '방 안의 초록 의자'를 영어로 쓴다.", answer: "세 개 → three bags / 방 안의 초록 의자 → a green chair in the room" }],
  ],
  [
    ["요일 · 달력과 연결하기", "Monday 월, Tuesday 화, Wednesday 수, Thursday 목, Friday 금, Saturday 토, Sunday 일이다. 영어 요일은 대문자로 시작한다. 오늘을 달력에서 찾고 Today is Monday처럼 실제 요일로 바꿔 쓴다. 일과에는 on Monday처럼 on을 붙인다.", { prompt: "목록을 가리고 Tuesday와 Sunday의 뜻을 적는다.", answer: "Tuesday → 화요일 / Sunday → 일요일" }],
    ["월 · 내 생일과 오늘 날짜", "January 1월, February 2월, March 3월, April 4월, May 5월, June 6월, July 7월, August 8월, September 9월, October 10월, November 11월, December 12월이다. 처음부터 모두 암기하려 하지 말고 오늘이 속한 월과 내 생일의 월을 영어 음성으로 듣고 적는다. 월 앞에는 in May처럼 in을 쓴다.", { prompt: "목록을 가리고 November와 March가 몇 월인지 적는다.", answer: "November → 11월 / March → 3월" }],
    ["순서·날짜 · 기수와 서수", "개수 one/two/three와 달리 순서는 first/1st 첫째, second/2nd 둘째, third/3rd 셋째, fourth/4th 넷째다. 대체로 -th를 붙이지만 fifth, eighth, ninth, twelfth, twentieth, twenty-first의 모양을 확인한다. 3 May는 the third of May 또는 May third로 읽는다. 오늘 날짜와 생일 두 개를 말하고 달력과 대조한다.", { prompt: "① 21st ② 5 May를 읽는 대로 영어로 쓴다.", answer: "21st → twenty-first / 5 May → May fifth 또는 the fifth of May" }],
    ["시간·빈도·기본 부사", "7:00 seven o'clock, 7:15 seven fifteen, 7:30 seven thirty, 7:45 seven forty-five처럼 숫자로 읽어도 된다. a.m.은 자정부터 정오 전, p.m.은 정오부터 자정 전이다. 12 a.m.은 자정, 12 p.m.은 정오라 혼동되면 00:00/12:00 또는 midnight/noon으로 확인한다. at seven, on Monday, in May, in the morning, at night를 묶어 익힌다. before는 ~전, after는 ~후다: before breakfast 아침 식사 전, after lunch 점심 식사 후. always 항상 > usually 보통 > often 자주 > sometimes 가끔 > never 한 번도 없음 순으로 빈도를 비교한다. 일반 동사 앞 I usually study, be 뒤 I am usually tired에 놓는다.", { prompt: "① 19:30을 a.m./p.m.을 붙여 영어로 읽는다. ② '월요일 7시에'를 전치사와 함께 쓴다.", answer: "19:30 → seven thirty p.m. / 월요일 7시에 → on Monday at seven" }],
    ["일반동사와 have의 두 쓰임", "be는 정체·상태, eat/read 같은 일반동사는 행동을 말한다. I have a pen의 have는 가지다, I have breakfast는 아침을 먹다라는 생활 표현이다. he/she/it은 has를 쓴다. work→works, study→studies, wash→washes지만 I/you/we/they 뒤에는 원형이다. 부정하면 She doesn't have a pen으로 has가 have로 돌아온다.", { prompt: "① She have a pen ② I am eat breakfast를 바르게 고친다.", answer: "첫 문장 → She has a pen (he·she·it 뒤에는 has) / 둘째 문장 → I eat breakfast (일반동사 문장에 am을 겹치지 않는다)" }],
  ],
  [
    ["대답 종류에 맞는 질문", "who 누구, what 무엇, where 어디, when 언제, why 왜, how 어떻게/상태가 어떤지, which 어느 것, whose 누구의 것을 묻는다. Who is she?→She is my sister. / Whose bag is this?→It is mine. how old 나이, how often 빈도, how long 기간, what time 시각을 묻는 덩어리다. How often do you read?→Every day. How old are you?→I'm twenty. 실제 나이를 공개할 필요는 없다. be 질문에는 Yes, I am / No, I'm not, 행동 질문에는 Yes, I do / No, I don't로 답한다.", { prompt: "Where do you study?와 When do you study?에 각각 어떤 정보로 답해야 하는지 적고 내 답을 한 문장씩 쓴다.", answer: "Where 질문 → 장소로 답한다 (I study in my room) / When 질문 → 시각·날로 답한다 (I study on Mondays)" }],
    ["문법 변형의 채점 방법", "질문·부정으로 바꾸면 주어, 동사, 필요한 도움말(do/does 또는 be)을 각각 표시한다. 뜻은 한국어로 한 번 되돌려 확인한다. 아래 '문법 변형 연습'의 정답을 펼치기 전에 먼저 쓰고, 확인 후 틀린 곳 하나만 이유와 함께 고친다. 정답 문장과 단어가 조금 달라도 문장 형태와 뜻이 모두 맞으면 가능하다. 상대의 you 질문에 내 대답은 I가 되는 관점 변화도 확인한다."],
  ],
  [
    ["can과 필요·금지·선택의 차이", "can/can't는 가능/불가능, must 또는 have to는 반드시 해야 할 필요·의무, mustn't는 하면 안 된다는 금지다. don't have to는 금지가 아니라 안 해도 된다는 뜻이다: You mustn't open the door(문을 열면 안 된다) / You don't have to open the door(문을 열 필요 없다). may/might는 상황에 따라 그럴 수도 있다는 가능성을 말한다: It might rain(비가 올 수도 있다). 이번 주에는 can 요청이 중심이며 다른 형태는 뜻 구별만 한다.", { prompt: "① '여기서 먹으면 안 된다' ② '오늘 여기 올 필요는 없다'를 각각 영어로 쓴다.", answer: "먹으면 안 된다 → You mustn't eat here (금지) / 올 필요는 없다 → You don't have to come here today (필요 없음)" }],
  ],
  [
    ["문장 소리와 자주 바뀌는 철자", "study→studying처럼 보통 -ing를 붙이고 make→making은 마지막 e를 빼며 sit→sitting은 자음을 겹친다. 여기서는 세 가지 예만 확인한다. 영어 음성의 I am READING처럼 정보가 되는 단어가 더 두드러지는지 듣고, 매 단어를 같은 길이로 끊지 말고 I'm reading / a short message처럼 뜻 덩어리로 말한다. 녹음의 빠르기보다 단어가 구별되는지가 먼저다.", { prompt: "make를 진행형으로 바꾸고 주어 We에 맞는 be를 골라 '우리는 차를 만들고 있다'를 쓴다.", answer: "진행형 → making / We의 be → are / 문장 → We are making tea" }],
  ],
  [
    ["some/any와 셀 수 있는 양", "보통 긍정에는 some, 부정·질문에는 any를 쓴다: I have some eggs / I don't have any eggs / Do you have any eggs? 다만 권유·요청에는 Would you like some tea?처럼 some을 쓸 수 있다. many는 셀 수 있는 복수, much는 셀 수 없는 양이다. a few eggs는 달걀 몇 개, a little milk는 우유 약간이다. bread/rice/water는 보통 셀 수 없어 a piece of bread, a bowl of rice, a glass of water로 단위를 붙인다.", { prompt: "① much eggs를 바르게 고친다. ② '빵 두 조각'을 단위와 함께 쓴다.", answer: "첫 번째 → many eggs (eggs는 셀 수 있는 복수) / 빵 두 조각 → two pieces of bread" }],
  ],
  [
    ["안·표면·지점과 이동", "in은 공간 안(in the room), on은 표면 위(on the table), at은 만나는 지점(at the station)에 초점을 둔다. between A and B는 A와 B 사이, to는 목적지(to the library), from은 출발지(from the station)다. 교통수단은 by bus/train, 걸어서는 on foot이다. 실제 위치 그림과 표현을 함께 확인한다.", { prompt: "① '기차로 도서관에 간다' ② '탁자 아래'를 영어로 쓴다.", answer: "기차로 도서관에 간다 → I go to the library by train / 탁자 아래 → under the table" }],
  ],
  [
    ["will과 going to로 계획 말하기", "이미 가진 계획은 I'm going to meet a friend로 말하고, 즉석에서 결정한 도움은 I'll call you처럼 will + 원형으로 말할 수 있다. 둘은 문맥에 따라 겹치므로 모든 경우를 칼같이 나누려 하지 않는다. will not=won't, I will=I'll, 질문은 Will you come?다. going to에는 am/are/is가 필요하고 will 뒤에는 am을 넣지 않는다. 다음 공지에서 will을 만나면 앞으로 할 일임을 읽는다.", { prompt: "① I will am come을 바르게 고친다. ② '나는 가지 않을 것이다'를 줄임말로 쓴다.", answer: "첫 문장 → I will come (will 뒤에는 원형만) / 가지 않을 것이다 → I won't go" }],
  ],
  [
    ["과거형을 기본형과 연결", "규칙형은 visit/visited, live/lived, study/studied, stop/stopped를 비교한다. 불규칙 기본형→과거형은 go/went, have/had, eat/ate, drink/drank, see/saw, buy/bought, make/made, get/got, come/came, take/took, give/gave, write/wrote다. 한 번에 모두 외우지 말고 이번 글에 필요한 4개를 골라 쓴다. -ed는 visited에서는 끝에 한 음절이 더 들리고 worked/played는 그와 다르므로 세 단어를 영어 음성으로 비교한다. I was tired와 I went를 비교해 be 과거와 행동 과거를 구별한다.", { prompt: "① Did you ate lunch?를 바르게 고친다. ② '나는 어제 그것을 샀다'를 쓴다.", answer: "첫 문장 → Did you eat lunch? (did 뒤에는 원형) / 어제 샀다 → I bought it yesterday" }],
  ],
  [
    ["몸의 상태도 같은 문장 뼈대로", "I'm sick은 아프다는 상태, My hand is cold는 손이 차다는 관찰이다. a cold는 감기라는 명사, cold water는 차가운 물의 형용사다. 어휘를 진료 지침처럼 쓰지 않고 상태를 전달하는 데 쓴다. should는 조언, must는 강한 의무이므로 제안을 무조건 must로 바꾸지 않는다. 필요한 도움은 I need help로 분명하게 말한다.", { prompt: "① '발 두 개'를 쓴다. ② '내 두 발은 차갑다'를 be를 맞춰 쓴다.", answer: "발 두 개 → two feet (foot의 복수) / 내 두 발은 차갑다 → My feet are cold (복수 주어라 are)" }],
  ],
  [
    ["좋아하는 활동과 동사의 짝", "play a game, play football, play the piano, listen to music, go swimming처럼 단어가 자연스럽게 함께 쓰이는 짝도 익힌다. I like dancing / I enjoy dancing / I want to dance를 비교한다. enjoy to dance는 이번 문장 틀에 맞지 않는다. 새 활동은 배운 명사·동사 한 개만 바꿔 말한다.", { prompt: "① I listen music을 바르게 고친다. ② '노래하고 싶다'를 want와 함께 쓴다.", answer: "첫 문장 → I listen to music (listen 뒤 대상 앞에 to) / 노래하고 싶다 → I want to sing" }],
  ],
  [
    ["대명사·위치·공지 문장의 재사용", "the books→them, the room→it처럼 수와 역할을 먼저 확인한다. 위쪽 above와 바로 표면에 닿은 on, 아래쪽 below와 아래에 있는 under는 그림에서 비교한다. The entrance is on the left / The exit is on the right는 출입 안내다. 모든 전치사 예외가 아니라 지금 그림과 공지의 위치를 설명한다.", { prompt: "① '그 가방들을 가져가 주세요'를 대명사로 쓴다. ② '도서관 안에서'를 쓴다.", answer: "가방들을 가져가 주세요 → Please take them (받는 자리의 복수는 them) / 도서관 안에서 → inside the library" }],
  ],
  [
    ["형용사·부사로 구체적인 이유", "comfortable shoes는 명사 shoes를 설명하므로 형용사 comfortable을 앞에 둔다. walk calmly는 행동 방식을 부사 calmly로 설명한다. 형용사에 -ly를 붙여 부사가 되는 경우가 있지만 fast처럼 같은 모양도 있어 모두 -ly를 붙이지 않는다. I prefer comfortable shoes because I walk a lot는 옷 선택을 설명하는 작은 문단의 시작이다.", { prompt: "① a shoes를 '신발 한 켤레'로 바르게 고친다. ② '편한 외투'를 쓴다.", answer: "신발 한 켤레 → a pair of shoes (shoes는 보통 복수) / 편한 외투 → a comfortable coat" }],
  ],
  [
    ["이야기의 배경과 사건을 구분", "I was waiting은 그 순간 진행 중이던 배경, my friend called는 끼어든 사건이다. nervous는 긴장한, worried는 걱정하는, relieved는 걱정이 풀려 안심한 상태다. 형용사를 I was 뒤에 붙여 사건과 감정을 구별한다.", { prompt: "① '내가 읽던 중 어머니가 오셨다'를 was -ing와 when으로 쓴다. ② '우리는 안심했다'를 쓴다.", answer: "읽던 중 어머니가 오셨다 → I was reading when my mother came (배경은 was reading, 끼어든 사건은 came) / 우리는 안심했다 → We were relieved" }],
  ],
  [
    ["비교의 철자와 가장 높은 정도", "big/bigger/biggest, easy/easier/easiest, expensive/more expensive/most expensive를 짝으로 적는다. good/better/best, bad/worse/worst는 따로 기억한다. 셋 중 가장 저렴한 선택은 the cheapest of the three다. 이번 과제의 둘 비교에는 than을 쓴다.", { prompt: "① This bag is more big than that bag을 바르게 고친다. ② '셋 중 가장 작은 것'을 쓴다.", answer: "첫 문장 → This bag is bigger than that bag (big은 g를 겹치고 -er) / 셋 중 가장 작은 것 → the smallest of the three" }],
  ],
  [
    ["이유·대조·선택의 연결", "and는 추가, but은 대조, or는 선택, so는 결과, because는 이유다. I was tired, so I rested와 I rested because I was tired는 같은 관계를 다른 순서로 말한다. Although I was tired, I read는 피곤하지만 읽었다는 반대 흐름이다. 연결어 수를 늘리는 것보다 이유와 결과를 맞춘다.", { prompt: "① '차 또는 물'을 쓴다. ② I was hungry, because I ate lunch를 이유와 결과가 맞도록 so로 고친다.", answer: "차 또는 물 → tea or water / 둘째 문장 → I was hungry, so I ate lunch (배고픔이 이유, 점심이 결과)" }],
  ],
  [
    ["정보를 전달할 때 사람·시간 고정", "The notice says that… 다음에는 원문의 사실을 문장으로 넣는다. 숫자·날짜·이름은 쉬운 말로 바꾼다고 바꾸면 안 된다. email address는 이메일 주소, phone number는 전화번호라는 단어 짝이다. 실제 개인정보 대신 가상 값을 사용한다.", { prompt: "① '구성원들에게 주소를 보내세요'를 쓴다. ② 공지의 register by 8 November가 무슨 뜻인지 적는다.", answer: "주소를 보내세요 → Send the address to the members / 공지 뜻 → 11월 8일까지 신청하라는 뜻 (by는 기한)" }],
  ],
  [
    ["현재완료의 형태와 경험 이외의 첫 확장", "과거분사는 과거형과 같기도 다르기도 하다: try/tried/tried, visit/visited/visited, go/went/gone, see/saw/seen, eat/ate/eaten, write/wrote/written, sleep/slept/slept. 경험 질문에 필요한 3개만 먼저 쓴다. for two years는 2년 동안, since 2024는 2024년부터다. I have lived here for two years는 과거에 시작해 지금까지 사는 기간을 나타낸다. 이미 끝난 어제 사건에는 과거형을 쓴다.", { prompt: "① I have went를 바르게 고친다. ② '2024년부터'를 쓴다.", answer: "첫 문장 → I have gone (have 뒤에는 과거분사) / 2024년부터 → since 2024" }],
  ],
  [
    ["설명하는 대상과 특징 선택", "kind/friendly는 사람의 친절함, beautiful/peaceful은 장소의 모습·느낌을 설명할 때 쓸 수 있다. boring은 지루하게 만드는, bored는 지루함을 느끼는 상태처럼 -ing/-ed 형용사 짝도 있다. The film is interesting / I am interested in the film을 비교한다. 관계절 주어를 who와 he로 두 번 넣지 않는다.", { prompt: "① '친절한 이웃'을 쓴다. ② '영화를 만드는 사람'을 who로 쓴다.", answer: "친절한 이웃 → a kind neighbour / 영화를 만드는 사람 → a person who makes films" }],
  ],
  [
    ["날씨와 가정의 주어", "날씨에는 의미상 특정 사물을 가리키지 않아도 it을 주어로 쓴다: It is sunny / It is raining. spring 봄, summer 여름, autumn/fall 가을, winter 겨울을 상황과 연결한다. 조건절의 if는 만약, 결과의 will/would는 현실 계획과 상상을 구분한다.", { prompt: "① Is windy ② If it will be cold, I'll wear a coat를 바르게 고친다.", answer: "첫 문장 → It is windy (날씨에도 주어 it) / 둘째 문장 → If it is cold, I'll wear a coat (가능한 미래 조건의 if절은 현재형)" }],
  ],
  [
    ["매체를 보며 상태·사실 구별", "I watch a film은 내가 보는 행동, The film was made…는 영화가 만들어진 사실이다. 현재 수동은 is/are + 과거분사: Food is not allowed(음식은 허용되지 않는다). 감상은 The scene is exciting / I am excited처럼 대상의 성질과 내 느낌을 구별한다.", { prompt: "① '그 영화는 인기 있다'를 쓴다. ② '그 장면이 나를 신나게 한다'를 내 느낌을 말하는 문장으로 바꾼다.", answer: "영화는 인기 있다 → The film is popular / 내 느낌 → I am excited by the scene (느낌을 받는 사람은 -ed 형용사)" }],
  ],
  [
    ["기기 동작도 구동사로", "turn on/off는 기기를 켜다/끄다다. turn on the light 또는 turn the light on은 가능하며 it으로 바꾸면 turn it on이다. bring은 말하는 쪽으로 가져오다, take는 다른 쪽으로 가져가다로 문맥을 비교한다. 모든 구동사의 분리 규칙이 같지는 않다.", { prompt: "① Please turn on the light의 the light를 it으로 바꾼다. ② '불을 꺼 주세요'를 쓴다.", answer: "it으로 → Please turn it on (대명사는 turn과 on 사이) / 불을 꺼 주세요 → Please turn off the light 또는 Please turn the light off" }],
  ],
  [
    ["기초부터 돌아보는 점검", "주어·동사가 있는지, 대상·소유·개수·시점이 맞는지부터 확인한 뒤 현재완료·관계절·조건문을 고른다. 이 과정은 선택한 초급 기초와 확장 항목을 다루며 영어 전체 문법이나 모든 생활어휘를 망라하지 않는다. 모르는 새 단어와 빠른 실제 음성에는 이후의 반복과 피드백이 필요하다.", { prompt: "① The visitors is here ② This is her book을 명사 없이 소유로 ③ She will visits를 바르게 고친다.", answer: "첫 문장 → The visitors are here (복수 주어) / 둘째 문장 → This is hers (명사 없이 소유) / 셋째 문장 → She will visit (조동사 뒤 원형)" }],
  ],
];

const grammarAnswers = [
  "I am not a teacher. / You are not a teacher. be 뒤 not을 두고 am/are를 유지한다.",
  "There are two chairs. / There isn't a pen. 두 개라 are와 chairs를 함께 바꾸고 하나의 부정에는 isn't를 쓴다.",
  "I don't drink tea. / She doesn't drink tea. doesn't 뒤에는 원형 drink다.",
  "Are you at home? / Does he work on Mondays? be 문장은 be를 앞으로, 행동은 does + 주어 + 원형으로 만든다.",
  "Can she write this message? / She can't write this message. can이 질문과 부정을 맡으므로 do를 넣지 않는다.",
  "Is she cooking now? / She isn't cooking now. 습관은 She cooks every day로 be + -ing를 쓰지 않는다.",
  "How much milk do you need? / How many apples do you need? milk는 양, apples는 셀 수 있는 개수다. 메모에서는 How much milk? / How many apples?도 가능하다.",
  "Don't take the subway. / The café is next to the bank. 첫 문장은 Don't + 원형이며 옆에 있다는 위치 관계는 두 장소를 바꿔도 같다.",
  "Are you going to study on Sunday? / I am not going to study at two. going to 앞 be를 유지한다.",
  "Did she buy a ticket? / We weren't busy. 행동 질문은 did 뒤에 bought가 아닌 원형 buy, be 부정은 were 뒤에 not이다.",
  "Could you give me a receipt? / We shouldn't wait. 요청은 could you, 하지 않는 편이 좋다는 제안은 shouldn't다.",
  "I'd like to swim. / I enjoy swimming. would like 뒤 to + 원형, enjoy 뒤 -ing다. swim은 -ing 앞에서 m을 한 번 더 쓴다.",
  "They are here. Please return them. / It is open. books는 주어 자리 they, 받는 자리 them이며 library는 it이다.",
  "I walk to work because it is good for me. / For example, I walk for twenty minutes every morning. 두 번째는 가능한 예이며 실제 자기 행동으로 바꿔도 된다.",
  "I was waiting at the café when my friend called. / We were waiting at the café when my friend called. 주어가 we이면 was 대신 were다.",
  "Book B is more difficult than Book A. / Book A is easier than Book B. difficult처럼 긴 형용사는 more를 붙이고, easy는 y를 i로 바꿔 -er을 붙인다.",
  "Although the session is short, it is useful. / 첫 문장은 그대로 두고 다음 문장 → However, it is useful. although는 절을 연결하고 however는 새 문장에서 대조한다.",
  "The email says that the meeting is online. / The email says that it ends at nine. that 생략도 가능하며 뒤에는 진술 순서를 유지한다.",
  "Have you ever visited Jeju? / I have never lost my suitcase. 경험 질문은 have + 주어, never 자체가 부정이므로 not을 겹치지 않는다.",
  "I have a neighbour who tells funny stories. / This is a library that opens early. who/that이 관계절 주어를 대신하므로 she/it을 다시 넣지 않는다.",
  "If I had a day off, I would go to the beach. / I will go to the beach if I have a day off. 첫 문장은 상상이고 둘째는 가능한 조건의 위치를 바꾼 것이다.",
  "The film was watched by many people. / The two films were watched by many people. 행동의 대상을 주어로 옮기고 단수 was/복수 were를 맞춘다.",
  "Look them up. / We ran out of them. these words와 eggs는 복수라 them이며, 분리 가능한 look up은 them을 사이에, run out of는 of 뒤에 둔다.",
  "Have you ever visited this garden? / If the weather is clear tomorrow, I'll visit the garden. 경험 질문과 미래 조건은 시점과 형태가 다르다.",
];

const wordContexts: string[] = [
  "My mother is a learner. My brother is my friend. 어머니/형제를 가리키는 명사를 I/you처럼 주어 자리와 구별한다.",
  "There is a green chair in the kitchen. The blue notebook is on the bed. 물건을 보고 색과 위치를 바꾼다.",
  "I wash before breakfast. I read after lunch. get up/eat/drink/sleep을 내 하루 순서로 배열한다.",
  "Who is she? She is my sister. Which day? Monday. 질문 말에 맞는 사람·날·장소를 답한다.",
  "I have a pen. Can you give me the form? I want to learn. have/take/give/go/come의 행동을 몸짓과 함께 구별한다.",
  "I'm thirsty now, but my sister is hungry. I am often tired. 상태 하나와 시간·빈도 하나를 골라 자기 상황을 쓴다.",
  "I'd like some rice and two eggs. Do you have any milk? 음식 네 가지를 장보기 메모에 개수/단위와 함께 쓴다.",
  "I go to the station by bus. The stop is between the bank and the café. 실제 지도가 아닌 연습 그림에 장소를 놓는다.",
  "Let's meet on Sunday at ten. Put the date on the calendar. 내 달력의 두 일정을 영어로 쓰되 개인 약속은 공개하지 않는다.",
  "I bought a ticket yesterday and visited a museum. 기본형 buy/visit를 과거형으로 바꿔 내 경험 두 문장을 만든다.",
  "My hand is cold. My foot is hot. The charger is broken. 몸의 상태와 물건의 상태를 구별해 요청 한 문장을 붙인다.",
  "I like music and enjoy dancing. Would you like to play a game? 취미 두 가지로 초대와 반응을 만든다.",
  "The entrance is on the left. Please return books at the front desk. 위치 단어로 연습 건물의 입구·출구를 설명한다.",
  "I prefer comfortable shoes because I walk every day. I wear a clean shirt. 옷 선택의 이유를 문단의 예시로 쓴다.",
  "I was worried while I waited. Then my friend called, and I felt relieved. 사건과 감정 단어를 시간표에 짝짓는다.",
  "The small bag is light, but the big bag is heavy. 가방 두 개 또는 이동 수단 둘을 같은 기준으로 비교한다.",
  "I agree with the idea because it is useful. However, a different choice is possible. 의견의 이유와 다른 선택을 하나씩 쓴다.",
  "Please send the link to the group members. Write your email address on the form. 가상 정보로 신청 안내를 요약한다.",
  "I've visited an island. I stayed in a hotel near a forest. 경험 하나에 장소 두 가지를 붙여 말한다.",
  "My neighbour is friendly. I like places where I can read quietly. 사람 특징과 장소 특징을 각각 쓴다.",
  "If it is rainy, I'll bring an umbrella. If it is sunny, I'll go to the beach. 날씨에 따라 다른 계획을 만든다.",
  "The actor is popular, but the plot is simple. I think the final scene is exciting. 작품 사실과 내 평가를 나눈다.",
  "Please turn it off. I'll look up the time and bring a map. 기기 동작·정보 확인·이동 준비를 말로 주고받는다.",
  "Visitors can see flowers and trees in the garden. The dog is near the tree. 관심 있는 동네 장소를 동식물·위치·규칙으로 설명한다.",
];

function makeWeek(seed: WeekSeed): LanguageWeek {
  const grammar = grammarSteps[seed.week - 1];
  const expression = expressions[seed.week - 1];
  const vocabulary = wordBanks[seed.week - 1];
  const previous = seed.week > 1 ? wordBanks[seed.week - 2] : [];
  const fourWeeksAgo = seed.week > 4 ? wordBanks[seed.week - 5] : [];
  const frames = seed.week === 1
    ? "사람·역할은 I am a learner / My mother is a learner, 좋아하는 대상은 I like music처럼 쓴다. I/you는 주어, am/are는 be 자리다. 첫날은 단어 4개의 뜻과 소리만 익혀도 된다."
    : seed.week === 2
      ? "물건은 This is a bag / These are books, 특징은 The bag is blue, 위치는 The pen is on the table로 바꿔 쓴다. on/under 뒤에는 위치 기준이 되는 물건을 둔다."
      : "사람·물건 명사는 I have a pen / There are two bags, 행동 동사는 I read after lunch, 상태 형용사는 I am tired / a clean shirt, 방식·빈도 부사는 I read quietly / I usually read로 쓴다. 전치사는 on the desk처럼 뒤에 대상을 붙이고, 연결어는 I read because I enjoy stories처럼 문장 뜻을 잇는다. 모든 단어를 한 틀에 넣지 말고 종류와 문맥을 고른다.";
  return {
    week: seed.week,
    title: seed.title,
    phase: seed.week <= 6 ? "foundation" : seed.week <= 12 ? "daily" : seed.week <= 18 ? "literacy" : "expression",
    goal: seed.goal,
    concepts: [
      ...foundations[seed.week - 1].map(([title, explanation, check]) => ({ title, explanation, kind: "foundation" as const, ...(check ? { check } : {}) })),
      ...seed.concepts.map(([title, explanation]) => ({ title, explanation, kind: "grammar" as const })),
      { title: `문법 초점 · ${grammar.title}`, explanation: grammar.explanation, kind: "grammar" as const },
      { title: "문법 변형 연습", explanation: `${grammar.task} 4일차에 정답을 펼치기 전에 먼저 쓴다. 다른 단어를 쓴 허용 답도 배운 형태와 뜻이 맞는지 확인한다. 틀린 부분은 원문→내 답→수정 답→이유 순서로 남기고 다음 날 다시 푼다.`, kind: "practice" as const, answer: grammarAnswers[seed.week - 1] },
      { title: "핵심어 16개를 읽기·회상·쓰기·사용으로", explanation: `1–4일에는 목록 순서대로 하루 4개, 5일에는 16개를 가리고 복습한다. ① 영어 음성으로 단어 전체를 듣고 읽기 ② 뜻 칸을 가리고 한국어 뜻 떠올리기 ③ 영어 칸을 가리고 철자 쓰기 ④ 이번 날 단어 중 하나를 아래 활용틀에 넣고 내 정보로 바꾸기 순서다. 뜻/철자/문장 사용은 각각 ○ 또는 다시로 기록한다. ${frames}`, kind: "method" as const },
      { title: "새 단어의 문맥과 누적 복습", explanation: `${wordContexts[seed.week - 1]} 1–4일의 첫 5분은 하루 4개씩 1주 전 목록과 4주 전 목록에서 실제 단어를 다시 꺼낸다. 각 날에 대상 단어를 적어 두었다. 아직 이전 주가 없으면 이번 주 앞날에 배운 단어를 쓴다. 틀린 단어는 다음 날 먼저 다시 쓰고, 5일차에는 오답 2개를 새 문장에 쓴다. 복습 기록 없이 체크만 완료하지 않는다.`, kind: "method" as const },
    ],
    examples: seed.examples.map(([text, meaning]) => ({ text, meaning })),
    vocabulary: vocabulary.map(([term, meaning]) => ({ term, meaning })),
    expressions: [expression],
    days: seed.practice.map(([task, output], index) => {
      const newWords = vocabulary.slice(index * 4, index * 4 + 4).map(([term]) => term);
      const previousWords = previous.slice(index * 4, index * 4 + 4).map(([term]) => term);
      const olderWords = fourWeeksAgo.slice(index * 4, index * 4 + 4).map(([term]) => term);
      const review = index === 4
        ? "이번 주 16개를 뜻·영어 철자를 가리고 다시 확인하고, 주중 오답 2개로 문장 2개를 만든다."
        : [
          previousWords.length ? `${seed.week - 1}주: ${previousWords.join(", ")}` : "이전 주 없음: 앞날에 배운 이번 주 단어 또는 오늘의 글자",
          olderWords.length ? `${seed.week - 4}주: ${olderWords.join(", ")}` : "4주 전 목록은 아직 없으므로 이번 주 앞날의 어려운 단어 2개",
        ].join(" / ");
      const wordTask = index < 4
        ? `새 핵심어 ${newWords.join(", ")} 네 개를 위의 읽기→뜻 회상→철자 쓰기→활용틀 순서로 익히고, 한 단어 이상으로 자기 문장을 쓴다.`
        : "새 단어는 추가하지 않고 핵심어 확인표의 다시 표시를 처리한다.";
      return {
        day: index + 1,
        title: dayTitles[index],
        task: `${dailyMinutes}분: ${routine}. 복습 대상: ${review} 전날 틀린 단어·문법은 첫 순서에 다시 푼다. ${wordTask} ${index === 0 ? "활동 전에 이 주의 새 선수 기초 카드를 읽고 카드 아래 확인 문제를 먼저 풀어 본 뒤 정답을 펼친다. 처음이라 양이 많으면 이번 주를 두 번 나누어 첫 회차는 기초·어휘, 둘째 회차는 활동·과제로 진행한다. " : ""}${index === 1 ? "이 주 예문을 화면의 듣기 버튼(브라우저 음성)으로 재생한다. 먼저 글을 가리고 두 번 듣고, 글을 보며 한 번 더 듣는다. 듣기 버튼이 재생되지 않으면 기기의 영어 텍스트 읽어주기를 쓰고, 영어 음성 기능이 없으면 아래 British Council A1 듣기에서 짧은 수업 하나의 음성·대본을 사용한다. 이 경우 아래 예문별 듣기를 그 수업의 인물·장소·핵심 행동 세 가지 듣기·대본 대조로 대체하고, 원래 예문의 듣기는 미확인으로 남긴다. " : ""}${task}${index === 3 ? ` 문법 변형: ${grammar.task} 먼저 쓴 뒤 '문법 변형 연습'의 정답을 펼쳐 대조하고 바뀐 부분에 표시한다.` : ""}${index === 2 ? ` 이번 주 표현 ${expression.phrase}를 예문의 상황과 뜻에 맞게 한 번 더 사용한다.` : ""}`,
        output: `${output} + ${index === 4 ? "16개 확인표·오답 문장 2개" : "새 핵심어 4개의 뜻/철자 확인·자기 문장 1개·누적 복습 기록"}${index === 1 ? " (대체 음성 사용 시 수업명·핵심 정보 3개·예문 듣기 미확인)" : ""}${index === 3 ? " + 문법 변형 2개·정답 대조·수정 이유" : ""}${index === 2 ? " + 이번 주 표현 사용 1회" : ""}`,
      };
    }),
    assignment: { ...seed.assignment, checks: [...seed.assignment.checks, "문법 변형 2개를 정답과 대조해 틀린 부분의 이유를 기록하고 이번 주 표현을 상황에 맞게 사용했다.", "핵심어 16개의 뜻·철자를 가리고 확인했고, 지정된 이전 주 단어와 오답의 복습 기록이 있다. 안 떠오른 항목은 다음 날 다시로 남겼다."] },
    recovery: `${seed.recovery} 새 어휘는 한 번에 16개를 외우려 하지 말고 하루 네 개씩 소리·뜻·철자를 연결한다. 두 번 틀린 것은 두 개만 남겨 다음 날 먼저 다시 하고, 기초가 낯설면 이 학습 주를 실제 2주 이상으로 늘린다. 체크 완료와 단어·문법의 장기 숙달은 다르다.`,
  };
}

const weeks: WeekSeed[] = [
  {
    week: 1,
    title: "소리와 이름, 첫 자기소개",
    goal: "알파벳을 소리와 연결하고 이름·사는 곳·관심사를 짧게 읽고 쓴다.",
    concepts: [
      ["준비와 소리", "노트나 메모 앱과 음성 녹음 기능을 준비한다. 영어 글자 이름과 단어 속 소리는 다르다. 이름 Mina의 철자는 M-I-N-A로 말하되 문장은 단어를 한 글자씩 읽지 않는다. 예문 옆 듣기 버튼으로 브라우저 음성을 재생해 듣고, 버튼이 재생되지 않으면 기기의 손쉬운 사용 또는 텍스트 읽어주기 설정에서 영어 음성을 골라 듣는다. 녹음은 타인에게 전송할 필요가 없다."],
      ["누가 + 어떤 상태인지", "주어는 누구의 이야기인지 알려 주는 말이다. I am은 '나는 ~이다', You are는 '당신은 ~이다'라는 문장 뼈대다. 이름은 대문자로 시작하고 문장 끝에 마침표를 쓴다. I'm은 I am을 줄인 같은 뜻이다."],
    ],
    examples: [
      ["Hi, I'm Mina. I live in Seoul.", "안녕하세요, 저는 미나예요. 서울에 살아요."],
      ["I am a learner. I like music.", "저는 학습자예요. 음악을 좋아해요."],
      ["How do you spell your name? M-I-N-A.", "이름 철자가 어떻게 되나요? M-I-N-A예요."],
    ],
    practice: [
      ["예문과 완성 예시에서 이름·장소·관심사를 각각 표시한다. I am과 I'm을 찾아 같은 뜻임을 확인하고 자기 이름의 대소문자 철자를 적는다.", "세 정보에 표시한 예문 + 내 이름 철자"],
      ["Hi, I'm과 I live in이 어디서 끊기는지 /를 표시한다. 들린 이름과 도시를 먼저 적고 원문과 대조한다. 이름 철자를 천천히 말한 뒤 녹음한다.", "들은 이름·도시 + 끊어 읽기 표시 + 철자 녹음 1개"],
      ["예문의 Mina, Seoul, music을 자기 정보로 바꾼다. 인사 → 이름 → 사는 곳 → 관심사 순서로 20초 소개를 세 번 말한다. 혼자라면 인사하는 상대 역할도 녹음한다.", "20초 소개 녹음 + 바꾼 단어 3개"],
      ["주간 과제 양식에 자기 정보 네 문장을 쓴다. 처음에는 예문을 보고 쓰고 두 번째에는 가려서 쓴다. 모르는 관심사 단어 하나만 사전으로 확인한다.", "소개 4문장 초안 + 확인한 단어 1개"],
      ["초안의 I 대문자, 문장 끝 표시, 이름·도시를 확인한다. 글을 덮고 다시 소개한 뒤 녹음과 글의 정보가 같은지 체크한다.", "수정 소개문 + 20초 재녹음 + 체크 근거"],
    ],
    assignment: {
      prompt: "새 학습 모임에 올릴 자기소개 4문장을 쓰고 같은 정보를 20초로 말한다. 실제 이름 대신 별명을 써도 된다.",
      template: "Hi, I'm __.\nI live in __.\nI am a __.\nI like __.",
      example: "Hi, I'm Joon.\nI live in Busan.\nI am a learner.\nI like movies.",
      checks: ["이름·도시·내 역할·관심사를 가리키는 문장 4개가 있다.", "I와 지명이 대문자이고 각 문장 끝에 마침표가 있다.", "글을 보지 않은 녹음에서 이름과 도시를 확인할 수 있다."],
    },
    recovery: "글자를 읽기 어렵다면 자기 이름과 I am 두 덩어리만 영어 음성으로 듣고 따라 한다. 4문장이 막히면 이름·도시 2문장을 먼저 쓴다. 다음 날 나머지 2문장을 붙이고 체크에 실제 문장과 녹음 시간을 적는다. 한 번에 매끄럽지 않아도 다시 녹음하면 된다.",
  },
  {
    week: 2,
    title: "주변 사물과 짧은 설명",
    goal: "물건 이름과 개수를 읽고 내 주변을 짧게 묘사한다.",
    concepts: [
      ["a/an과 여러 개", "셀 수 있는 하나의 물건 앞에는 a를, 모음 소리로 시작하면 an을 붙인다: a desk, an apple. 여러 개면 보통 -s를 붙인다. 두 개는 two books다. this는 가까운 하나, these는 가까운 여러 개를 가리킨다."],
      ["있다고 말하기", "There is는 하나가 있다는 뜻이고 There are는 여러 개가 있다는 뜻이다. on은 위에, under는 아래에를 나타낸다. 물건 → 위치를 붙이면 There is a book on my desk처럼 구체적으로 설명할 수 있다."],
    ],
    examples: [["This is a notebook. It is blue.", "이것은 공책이에요. 파란색이에요."], ["There is an apple on the table.", "탁자 위에 사과 하나가 있어요."], ["There are two bags under the desk.", "책상 아래에 가방 두 개가 있어요."]],
    practice: [
      ["예문에서 물건·개수·위치를 세 색이나 기호로 표시한다. 실제 방에서 물건 4개를 골라 영어 이름을 적는다.", "물건 4개 목록 + 개수·위치 표시"],
      ["a notebook, an apple, two bags의 개수와 a/an 소리를 구별한다. 들은 문장을 받아쓰고 단수와 복수를 원문에 대조한다.", "받아쓰기 3문장 + 개수 수정 표시"],
      ["눈앞의 물건을 가리키며 This is로 소개하고 There is/are로 위치를 말한다. 상대 역할로 Where is it?을 묻고 on/under로 답한다.", "물건 4개를 설명한 30초 녹음"],
      ["주간 양식으로 책상 주변 4문장을 쓴다. 하나인 물건 두 개, 여러 개인 물건 한 무리, 색깔 한 가지를 넣는다.", "주변 설명 4문장 초안"],
      ["실제 물건과 글의 개수를 대조한다. 하나에는 is, 여러 개에는 are를 썼는지 고친 뒤 사진 없이 글만 보고 위치를 그려 본다.", "수정문 + 설명에 맞춘 간단한 배치 그림"],
    ],
    assignment: { prompt: "내 책상 또는 가상의 책상을 4문장으로 설명한다. 문장만 읽어도 물건과 위치를 그릴 수 있게 쓴다.", template: "This is a __. It is __.\nThere is a/an __ on __.\nThere are __ __ under __.", example: "This is a notebook. It is green.\nThere is an apple on the table.\nThere are two bags under the desk.", checks: ["하나의 물건에 a/an, 여러 개에 숫자와 복수형을 썼다.", "is와 are가 실제 개수와 맞는다.", "위치가 담긴 문장 2개를 보고 그림에 물건을 배치했다."] },
    recovery: "개수와 문장 만들기를 동시에 하기 어렵다면 a book / two books만 먼저 짝짓는다. There is a book을 쓴 뒤 마지막에 on the desk를 덧붙인다. 책·가방 두 단어로 다시 연습하고 과제의 네 문장으로 돌아온다.",
  },
  {
    week: 3,
    title: "하루 습관과 현재형",
    goal: "일과를 읽고 시간 순서로 하루를 소개한다.",
    concepts: [
      ["자주 하는 일", "현재형은 반복되는 습관에도 쓴다. I work는 '나는 일한다'이고 She works는 '그녀는 일한다'다. I/you/we/they와 달리 he/she/it 뒤 동사에는 보통 -s가 붙는다. 주어와 행동을 먼저 찾으면 문장이 길어져도 읽기 쉽다."],
      ["빈도와 시간", "usually는 보통, sometimes는 가끔을 뜻한다. I usually study처럼 일반 행동 동사 앞에 둔다. at seven은 7시에, in the morning은 아침에다. 시각이 애매하면 seven in the evening처럼 아침·저녁을 덧붙인다."],
    ],
    examples: [["I usually get up at seven in the morning.", "저는 보통 아침 7시에 일어나요."], ["My friend works at home.", "제 친구는 집에서 일해요."], ["I sometimes read after dinner.", "저는 가끔 저녁 식사 후에 책을 읽어요."]],
    practice: [
      ["완성 예시에서 주어에 동그라미, 행동에 밑줄을 긋는다. 내 어제 일과를 한국어로 4개 적고 반복되는 습관을 고른다.", "주어·행동 표시 + 습관 4개 목록"],
      ["시각, usually, sometimes를 듣고 적는다. 원문과 비교한 다음 get up과 after dinner를 덩어리로 따라 말한다.", "시각·빈도 받아쓰기 + 짧은 따라 말하기 녹음"],
      ["아침 → 낮 → 저녁 순서로 일과를 말한다. 두 번째에는 친구 한 명의 습관을 He/She로 바꿔 한 문장 말한다.", "내 일과 30초 + 친구 습관 1문장"],
      ["양식의 시간과 행동을 자기 일과로 바꾼다. usually와 sometimes를 하나씩 넣고 순서대로 4문장을 쓴다.", "하루 일과 4문장"],
      ["시간이 하루 순서와 맞는지, I 뒤에 불필요한 -s가 없는지 확인한다. 친구 문장은 주어와 동사의 -s를 짝지어 다시 말한다.", "수정 일과문 + I/She 대조 문장 1쌍"],
    ],
    assignment: { prompt: "학습 파트너에게 평일 일과를 4문장으로 알린다. 시간과 빈도를 넣어 언제 하는지 알 수 있게 한다.", template: "I usually __ at __ in the morning.\nI __ in the afternoon.\nI sometimes __ after __.\nI __ at __ in the evening.", example: "I usually get up at seven in the morning.\nI work in the afternoon.\nI sometimes walk after dinner.\nI study at nine in the evening.", checks: ["아침·낮·저녁 행동이 순서대로 들어 있다.", "usually와 sometimes를 실제 행동 동사 앞에 사용했다.", "시간을 가리고 말한 녹음과 글의 일과 3개가 일치한다."] },
    recovery: "동사가 떠오르지 않으면 work, study, read 세 개만 쓴다. 시간 없이 I study를 먼저 완성한 뒤 at nine을 붙인다. 3문장이 가능해지면 빈도 표현과 네 번째 문장을 추가한다.",
  },
  {
    week: 4,
    title: "질문을 만들고 되묻기",
    goal: "기본 정보를 묻고 답하며 못 알아들으면 반복을 요청한다.",
    concepts: [
      ["질문하는 순서", "Are you a learner?는 상태를 묻고 Do you study at night?는 행동을 묻는다. 행동 질문은 Do + you + 동사 순서다. What은 무엇, Where는 어디, When은 언제를 묻는다. Where do you work?처럼 질문 말 뒤에 do you를 붙인다."],
      ["짧게 답하고 한 정보 더", "Yes, I do. / No, I don't.로 먼저 답하고 I study at night.처럼 정보를 보탠다. Repeat는 반복하다는 뜻이다. Could you repeat that, please?는 알아들은 척하지 않고 다시 들을 기회를 만드는 표현이다."],
    ],
    examples: [["Where do you study? I study at home.", "어디에서 공부하나요? 집에서 공부해요."], ["Do you work on Fridays? Yes, I do.", "금요일에 일하나요? 네, 그래요."], ["Could you repeat that, please?", "다시 말씀해 주시겠어요?"]],
    practice: [
      ["예문 질문이 장소·예/아니요·반복 중 무엇을 요구하는지 적는다. 완성 대화에서 물음표로 끝나는 문장을 찾는다.", "질문 3개의 목적 메모"],
      ["Where, Do, Could로 시작하는 소리를 구별한다. 질문을 들을 때 답부터 떠올려 보고 원문을 확인한다.", "들린 질문 시작말 3개 + 짧은 답"],
      ["질문자와 답변자 역할을 번갈아 맡는다. 장소, 시간, 취미를 묻고 답한 뒤 일부러 한 번 반복을 요청한다.", "질문·답변 3쌍 + 반복 요청 녹음"],
      ["처음 만난 학습자와의 대화 6줄을 쓴다. 질문 2개, 각각의 답, 반복 요청과 재질문을 넣는다.", "6줄 대화 초안"],
      ["질문과 답의 정보 종류를 연결한다. 장소 질문에 시간이 답으로 나왔다면 고친다. 원고를 가리고 2쌍을 다시 말한다.", "질문-답 연결 표시 + 2쌍 재녹음"],
    ],
    assignment: { prompt: "학습 모임에서 상대의 공부 장소와 시간을 묻는 대화 6줄을 쓴다. 한 번은 반복을 요청한다.", template: "A: Where do you __?\nB: I __.\nA: When do you __?\nB: Could you __?\nA: When do you __?\nB: I __.", example: "A: Where do you study?\nB: I study at home.\nA: When do you study?\nB: Could you repeat that, please?\nA: When do you study?\nB: I study at eight in the evening.", checks: ["Where와 When 질문이 각각 장소와 시간으로 답해진다.", "행동 질문의 do you 뒤에 동사 원형이 있다.", "반복 요청 후 같은 질문을 다시 하는 흐름이 녹음에 있다."] },
    recovery: "Are와 Do가 섞이면 이번에는 Do you study? 한 가지 질문으로 좁힌다. Yes, I do.를 답한 뒤 Where를 앞에 붙여 장소 질문으로 늘린다. 반복 요청 한 문장은 읽으면서 사용해도 된다.",
  },
  {
    week: 5,
    title: "할 수 있는 일과 필요한 도움",
    goal: "가능한 일·필요한 것을 구분하고 구체적인 도움을 요청한다.",
    concepts: [
      ["can + 동사", "can은 할 수 있다는 뜻이며 뒤에는 형태를 바꾸지 않은 동사를 둔다. I can write, She can write처럼 주어가 바뀌어도 writes가 되지 않는다. can't는 할 수 없다는 뜻이다. 잘 못하는 일은 짧은 덧설명으로 분명히 한다."],
      ["필요와 요청", "I need a file은 파일이 필요하다, I want to learn은 배우고 싶다는 뜻이다. Can you help me with this form?처럼 요청 대상과 일을 붙이면 상대가 무엇을 해 줄지 안다. form은 정보를 적는 양식이다."],
    ],
    examples: [["I can read this message, but I can't answer it yet.", "이 메시지는 읽을 수 있지만 아직 답하지는 못해요."], ["I need a little more time.", "시간이 조금 더 필요해요."], ["Can you help me with this form?", "이 양식 작성 좀 도와주실 수 있나요?"]],
    practice: [
      ["예문에서 능력·필요·요청을 구분한다. 내가 할 수 있는 일 2개와 도움 필요한 일 1개를 한국어로 적는다.", "세 범주 표시 + 내 상황 3개"],
      ["can과 can't가 들리는 위치를 기록하되 소리만 추측하지 말고 문장 뜻도 확인한다. 각 문장을 원문과 대조해 긍정/부정을 표시한다.", "긍정·부정 표시 + 놓친 소리 메모"],
      ["I can으로 시작해 가능한 일을 말하고 Can you help me with…?로 요청한다. 상대가 무엇을 도와야 하는지 답하는 역할도 한다.", "능력 2문장 + 요청·응답 1쌍 녹음"],
      ["주간 양식에 가능한 일, 어려운 일, 필요한 것, 요청을 순서대로 쓴다. this만 쓰지 말고 form이나 message를 넣는다.", "도움 요청 4문장 초안"],
      ["can 뒤 동사 형태와 도움 대상을 확인한다. 요청만 읽고 무엇이 필요한지 한국어로 재진술한 뒤 모호한 곳을 고친다.", "수정 요청문 + 필요한 도움 1줄"],
    ],
    assignment: { prompt: "새 모임 신청서를 작성하며 도움을 구하는 4문장을 쓴다. 지금 가능한 것과 필요한 것을 구분한다.", template: "I can __.\nI can't __ yet.\nI need __.\nCan you help me with __?", example: "I can read the questions.\nI can't write my address in English yet.\nI need an example.\nCan you help me with this form?", checks: ["can/can't 뒤에 동사 원형을 썼다.", "어려운 일과 요청하는 도움이 같은 상황을 가리킨다.", "요청문만 듣고 도움 대상을 확인할 수 있다."] },
    recovery: "요청이 길어지면 Can you help me?부터 말하고 with this form을 붙인다. 할 수 없는 일을 말하기 부담스러우면 I need an example만 연습한 뒤 원래 네 문장에 돌아온다.",
  },
  {
    week: 6,
    title: "평소와 지금을 구분하는 기초 통합",
    goal: "자기소개·습관·현재 행동을 묶어 읽고 쓰며 짧은 대화를 이어 간다.",
    concepts: [
      ["지금 하는 일", "I am studying은 지금 공부 중이라는 뜻이다. am/are/is + 동사-ing를 현재진행형이라고 부른다. I study every day는 습관, I am studying now는 현재 행동이다. 모든 동사에 적용하려 하지 말고 study/work/read로 연습한다."],
      ["정보를 묶기", "and는 비슷한 정보를 잇고 but은 다른 점을 잇는다. 한 문장이 길어지면 마침표로 나눠도 된다. 소개 → 평소 → 지금 → 질문 순서로 말하면 다음 말을 찾기 쉽다."],
    ],
    examples: [["I study after dinner, but today I am studying before work.", "저는 저녁 식사 후 공부하지만 오늘은 출근 전에 공부하고 있어요."], ["My name is Yuna, and I live in Incheon.", "제 이름은 유나이고 인천에 살아요."], ["I'm reading a short message now. What are you doing?", "지금 짧은 메시지를 읽고 있어요. 무엇을 하고 있나요?"]],
    practice: [
      ["예문에서 평소 행동과 현재 행동을 나눈다. 1주차 소개와 3주차 일과를 다시 읽고 아직 쓸 수 있는 문장을 두 개 고른다.", "평소/지금 분류 + 재사용 문장 2개"],
      ["now, today, every day를 듣고 어느 시점인지 적는다. am studying의 am이 빠지지 않도록 한 덩어리로 따라 말한다.", "시간 표현 기록 + 진행형 2회 녹음"],
      ["이름·사는 곳·평소 일과·지금 하는 일을 40초로 말하고 What are you doing?으로 마무리한다. 상대 역할로 한 문장 답한다.", "40초 소개와 질문·답 녹음"],
      ["양식을 이용해 소개 5문장과 질문 1개를 쓴다. 평소와 지금의 행동이 실제로 다른지 확인한다.", "소개문 5문장 + 질문"],
      ["1주차 녹음과 비교해 이번에 추가한 정보를 표시한다. 과제 체크에서 막힌 항목에 해당하는 주차 번호를 적고 다음 학습 시작점을 정한다.", "최종 소개문 + 녹음 + 보완할 주차 1개"],
    ],
    assignment: { prompt: "새 학습 파트너에게 보낼 소개문 5문장과 질문 1개를 작성하고 40초 정도로 말한다.", template: "I'm __.\nI live in __.\nI usually __.\nToday I am __.\nI can __.\nWhat are you __?", example: "I'm Yuna.\nI live in Incheon.\nI usually study at night.\nToday I am reading before work.\nI can read short messages.\nWhat are you doing?", checks: ["소개·습관·현재 행동·가능한 일이 각각 있다.", "진행 중인 행동에 am/are/is와 -ing를 함께 썼다.", "40초 내외의 녹음에 마지막 질문과 짧은 답변이 있다." ] },
    recovery: "습관과 지금이 섞이면 I study at night / I am studying now 두 문장만 비교한다. 소개가 멈추면 다섯 핵심어를 메모하고 다시 녹음한다. 이름·장소도 어렵다면 1주, 질문이 어렵다면 4주로 돌아가 해당 과제만 다시 한다.",
  },
  {
    week: 7,
    title: "메뉴 읽기와 주문·가격 확인",
    goal: "메뉴의 품목과 가격을 읽고 주문 내용을 확인한다.",
    concepts: [
      ["수량과 주문", "I'd like는 I would like의 줄임말로 주문할 때 '원합니다'라는 뜻이다. two sandwiches처럼 개수를 붙이고 some water처럼 보통 개수로 세지 않는 물에는 some을 쓴다. 처음에는 셀 수 있는 음식 두 가지와 water만 연습한다."],
      ["금액 확인", "How much is it?은 가격 질문이다. 숫자는 들리는 대로 넘기지 말고 금액을 되말해 확인한다. For here or to go?는 매장에서 먹는지 가져가는지 묻는다. 예시 금액은 연습용이며 실제 가격이 아니다."],
    ],
    examples: [["Menu: tea £2, sandwich £4, soup £3.", "메뉴: 차 2파운드, 샌드위치 4파운드, 수프 3파운드."], ["I'd like two sandwiches and some water, please.", "샌드위치 두 개와 물을 주세요."], ["It's eight pounds. Eight pounds, right?", "8파운드예요. 8파운드가 맞나요?"]],
    practice: [
      ["메뉴에서 품목과 가격을 짝짓고 차 한 잔과 수프 하나의 합계를 적는다. 완성 예시의 주문과 금액도 계산한다.", "가격 대응표 + 두 주문 합계"],
      ["two와 eight, 음식 이름을 받아쓴다. 공식 듣기를 고르면 Ordering in a café의 주문 품목을 적고 대본으로 확인한다.", "주문 품목·개수·금액 듣기 기록"],
      ["손님과 직원 역할로 주문 → 매장/포장 → 금액 → 재확인을 번갈아 말한다. 주문 품목을 바꾸어 두 번 반복한다.", "두 가지 주문 대화 녹음"],
      ["제공된 메뉴 가격을 이용해 주문 대화 6줄을 쓴다. 주문, 포장 여부, 합계와 금액 재확인을 넣는다.", "6줄 주문 대화"],
      ["주문 개수와 합계가 맞는지 다시 계산한다. 글을 가리고 주문하고, 녹음에서 품목이 빠졌으면 그 문장만 다시 말한다.", "수정 대화 + 확인한 합계 + 재녹음"],
    ],
    assignment: { prompt: "차 1개와 수프 1개를 주문하고 포장과 총액을 확인하는 6줄 대화를 쓴다. 메뉴 가격만 사용한다.", template: "A: I'd like __, please.\nB: For here or to go?\nA: __, please.\nB: That's __ pounds.\nA: __ pounds, right?\nB: Yes.", example: "A: I'd like a tea and a soup, please.\nB: For here or to go?\nA: To go, please.\nB: That's five pounds.\nA: Five pounds, right?\nB: Yes.", checks: ["주문에 품목과 개수가 있다.", "메뉴의 2+3과 총액 five가 일치한다.", "포장 여부와 금액 재확인을 말로도 수행했다."] },
    recovery: "가격이 안 들리면 숫자를 추측하지 말고 Could you repeat the price, please?를 사용한다. 품목 하나와 금액 하나만 반복한 뒤 두 품목 주문으로 돌아온다.",
  },
  {
    week: 8,
    title: "길 찾기와 이동 안내",
    goal: "짧은 안내를 읽고 경로를 설명하거나 다시 확인한다.",
    concepts: [
      ["행동부터 말하는 안내", "Go straight, Turn left처럼 주어 없이 동사부터 시작하면 이동을 안내할 수 있다. first는 먼저, then은 그다음이다. 한 문장에 한 행동을 넣으면 듣는 사람이 따라가기 쉽다."],
      ["위치 관계", "next to는 바로 옆, opposite는 맞은편이다. left는 왼쪽, right는 오른쪽이며 Is it on the left?로 방향을 확인한다. 실제 이동에서는 이 연습 지도 대신 현장 표지와 안전한 경로를 확인한다."],
    ],
    examples: [["Go straight and turn left at the café.", "곧장 가다가 카페에서 왼쪽으로 도세요."], ["The library is next to the bank.", "도서관은 은행 바로 옆에 있어요."], ["Is the station on the right? Yes, opposite the park.", "역이 오른쪽에 있나요? 네, 공원 맞은편이에요."]],
    practice: [
      ["완성 예시를 읽고 출발점, 회전 지점, 목적지를 간단히 그린다. 예문 속 next to와 opposite는 별도 위치 그림으로 구분한다.", "경로 그림 1개 + 위치 관계 그림 2개"],
      ["left/right와 café/bank를 듣고 화살표로 메모한다. 글을 보기 전 경로를 한 번 그린 뒤 원문과 비교한다.", "들어서 그린 경로 + 수정 화살표"],
      ["내 그림을 보며 길을 안내한다. 상대 역할에서 Is it on the left?로 한 번 확인하고 답한다.", "길 안내와 확인 질문 30초 녹음"],
      ["가상의 모임 장소까지 안내 4문장과 확인 질문·답을 쓴다. 길에서 모르는 새 장소 이름을 많이 늘리지 않는다.", "안내 4문장 + 질문·답"],
      ["문장을 순서대로 따라가며 손가락으로 그림의 경로를 짚는다. 마지막 지점이 목적지인지 확인하고 방향 표현을 고친다.", "수정 경로문 + 목적지 도착 표시"],
    ],
    assignment: { prompt: "버스 정류장에서 모임 장소인 도서관까지의 가상 경로를 쓰고 녹음한다. 완성 예시의 배치를 쓰거나 자기 그림을 먼저 그린다.", template: "Start at __.\nGo __.\nTurn __ at __.\nThe library is __.\nQ: Is it __?\nA: __.", example: "Start at the bus stop.\nGo straight.\nTurn left at the café.\nThe library is next to the bank.\nQ: Is it next to the bank?\nA: Yes, it is.", checks: ["출발점·이동·회전 지점·목적지가 글에 있다.", "글을 순서대로 따라간 그림이 목적지에서 끝난다.", "위치 확인 질문과 답이 서로 일치한다."] },
    recovery: "방향이 섞이면 글을 길게 고치기 전에 직진·좌회전 두 화살표만 그린다. Go straight. Turn left.를 말한 뒤 장소를 하나씩 추가한다. 읽고 그린 경로와 원래 그림이 같아지면 다시 녹음한다.",
  },
  {
    week: 9,
    title: "약속 잡기와 일정 변경",
    goal: "날짜·시간이 담긴 메시지를 읽고 약속을 제안·확정한다.",
    concepts: [
      ["계획 말하기", "be going to + 동사는 하려는 계획이다. I'm going to study on Saturday는 토요일에 공부할 계획이라는 뜻이다. on은 요일·날짜 앞, at은 시각 앞에 쓴다. 시간대를 건너는 상대에게는 KST처럼 시간대도 적는다. KST는 한국 표준시다."],
      ["제안과 확정", "Are you free…?는 시간이 있는지 묻는다. How about…?로 대안을 낸 뒤 Let's meet…로 최종 약속을 확인한다. tomorrow만 쓰면 나중에 읽을 때 혼동될 수 있으므로 요일·날짜·시각을 함께 확인한다."],
    ],
    examples: [["Are you free on Saturday at two in the afternoon?", "토요일 오후 2시에 시간 있나요?"], ["I'm going to work on Saturday. How about Sunday?", "토요일에는 일할 계획이에요. 일요일은 어때요?"], ["Let's meet on Sunday, 8 November, at 14:00 KST.", "11월 8일 일요일 한국 시간 14시에 만나요."]],
    practice: [
      ["예시 대화에서 최초 제안, 거절 이유, 최종 약속을 구분한다. 날짜·시각·장소를 한 표에 적고 빠진 정보가 있는지 찾는다.", "일정 정보표 + 빠진 정보 메모"],
      ["Saturday/Sunday와 two/four 같은 시간 표현에 집중한다. 들은 요일과 시각을 적고 원문에서 확인한다.", "요일·시각 받아쓰기 + 수정 1개"],
      ["제안 → 시간이 안 되는 이유 → 대안 → 확정 순서로 말한다. 두 번째에는 시각만 바꾸고 상대가 되말하게 한다.", "약속 대화 두 번 녹음"],
      ["양식으로 모임 일정 메시지 4줄을 쓴다. 예시 날짜는 연습용이며 자기 약속에는 실제 날짜와 요일을 달력으로 확인한다.", "일정 메시지 4줄 + 달력 확인 표시"],
      ["최종 메시지만 보고 달력에 날짜·시각·장소를 적어 본다. 앞선 제안과 달라도 마지막 합의가 분명한지 고친다.", "최종 확정 메시지 + 일정 메모"],
    ],
    assignment: { prompt: "연습 상황: 2026년 11월 7일 토요일 제안을 11월 8일 일요일로 바꾸고 온라인 모임을 확정한다.", template: "A: Are you free on __ at __?\nB: I'm going to __. How about __?\nA: That works. Let's meet online on __ at __ KST.\nB: Confirmed: __.", example: "A: Are you free on Saturday at 14:00?\nB: I'm going to work. How about Sunday?\nA: That works. Let's meet online on Sunday, 8 November, at 14:00 KST.\nB: Confirmed: Sunday, 8 November, 14:00 KST, online.", checks: ["불가능한 일정과 대안이 구분된다.", "마지막 확인에 날짜·시각·시간대·온라인 장소가 있다.", "두 사람의 최종 일정 정보가 동일하다."] },
    recovery: "날짜를 말하다 멈추면 먼저 Sunday, 14:00, online처럼 핵심 정보만 적는다. 완성 문장으로 옮긴 뒤 상대의 최종 확인과 하나씩 대조한다. 날짜나 시간대를 추측하지 말고 확인 질문을 쓴다.",
  },
  {
    week: 10,
    title: "지난 일과 경험 나누기",
    goal: "짧은 과거 경험을 읽고 사건과 느낌을 말한다.",
    concepts: [
      ["끝난 일은 과거형", "과거형은 이미 끝난 행동을 나타낸다. work→worked처럼 -ed를 붙이는 것도 있고 go→went, have→had처럼 형태가 바뀌는 것도 있다. 이번에는 예문에 나온 went, had, visited만 사용해도 된다. yesterday는 어제, last weekend는 지난 주말이다."],
      ["과거 질문과 부정", "Did you go?는 갔는지 묻는다. did가 과거를 표시하므로 뒤의 went를 go로 되돌린다. I didn't go도 같은 원리다. 사건 뒤에 It was fun처럼 느낌을 붙이면 대화가 한 번 더 이어진다."],
    ],
    examples: [["I went to the park last weekend.", "지난 주말 공원에 갔어요."], ["We had lunch near the river. It was quiet.", "우리는 강 근처에서 점심을 먹었어요. 조용했어요."], ["Did you visit the museum? No, I didn't.", "박물관에 갔나요? 아니요, 가지 않았어요."]],
    practice: [
      ["예문과 완성 예시에서 언제·어디·무엇·느낌을 표시한다. 동사 원형과 과거형 3쌍을 나란히 적는다.", "경험 정보 4종 + 동사 짝 3개"],
      ["went, had, didn't가 들리는 부분을 적는다. 이야기의 장소와 하지 않은 일을 듣고 원문으로 답을 확인한다.", "장소·하지 않은 일 답 + 동사 받아쓰기"],
      ["지난 주말 경험을 30초로 말한다. Did you…? 질문을 스스로 던지고 짧은 답 뒤에 장소나 느낌을 더한다.", "과거 경험 + 질문·답 녹음"],
      ["사실 또는 분명히 표시한 가상 경험을 4문장으로 쓴다. 시간, 두 행동, 느낌이 양식과 연결되게 한다.", "경험 4문장 + 과거 질문 1개"],
      ["did 뒤의 동사가 원형인지 확인한다. 글을 덮고 사건 두 개를 순서대로 말한 후 글의 시간과 일치하는지 본다.", "수정 경험문 + 순서대로 말한 녹음"],
    ],
    assignment: { prompt: "지난 주말 이야기를 4문장으로 쓰고 상대에게 과거 질문 하나를 덧붙인다. 특별한 사건 대신 집에서 보낸 하루도 가능하다.", template: "Last weekend, I __.\nI __ with __.\nWe __.\nIt was __.\nDid you __?", example: "Last weekend, I went to the park.\nI had lunch with my sister.\nWe visited a small museum.\nIt was interesting.\nDid you go out last weekend?", checks: ["지난 시점과 과거 행동 2개 이상이 있다.", "Did you 뒤에는 go/visit 같은 원형을 사용했다.", "녹음의 사건 순서와 글의 사건 순서가 같다."] },
    recovery: "과거형이 떠오르지 않으면 go/went, have/had 두 쌍만 복습한다. 어제 한 일 두 문장을 먼저 쓰고 느낌 한 문장을 더한다. 과거 질문을 틀렸다면 Did you go? 한 문장을 고쳐 다시 말한다.",
  },
  {
    week: 11,
    title: "문제 설명과 대안 요청",
    goal: "일상 서비스에서 문제를 설명하고 원하는 해결을 정중하게 요청한다.",
    concepts: [
      ["관찰과 희망 구분", "It doesn't work는 작동하지 않는다는 관찰이다. I'd like a replacement는 교체를 원한다는 요청이다. 문제 → 언제부터/상태 → 원하는 조치 순서로 짧게 말한다. 제품에 대해 it doesn't, 복수 물건에 대해 they don't를 쓴다."],
      ["정중한 요청과 가능한 대안", "Could you…?로 부탁하고 Is there another…?로 대안을 묻는다. 단정하거나 비난하는 말보다 확인한 사실을 쓴다. Please check this는 확인 요청이다. 환불이나 교체의 실제 가능 여부는 해당 서비스가 결정하므로 연습 답변을 보장으로 생각하지 않는다."],
    ],
    examples: [["The ticket machine doesn't work.", "발권기가 작동하지 않아요."], ["I bought this charger yesterday, but it doesn't charge my phone.", "어제 이 충전기를 샀지만 휴대폰이 충전되지 않아요."], ["Could you check it? Is there another charger?", "확인해 주시겠어요? 다른 충전기가 있나요?"]],
    practice: [
      ["예문과 완성 예시에서 사실과 요청에 다른 표시를 한다. 문제가 무엇인지 한국어 한 줄로 요약한다.", "사실/요청 표시 + 문제 요약"],
      ["doesn't, yesterday, another를 듣고 메모한다. 특히 부정을 놓쳤는지 원문과 비교한다.", "작동 여부·구매 시점·대안 듣기 기록"],
      ["고객 역할로 문제 2문장과 요청 1문장을 말한다. 직원 역할로 Can I see it?을 말하고 물건을 보여주는 답을 한다.", "고객·직원 대화 4턴 녹음"],
      ["양식에 가상 고장 상황을 써서 지원 메시지 4문장을 만든다. 실제 구매 정보나 주문 번호를 공개할 필요는 없다.", "지원 요청 4문장 초안"],
      ["요청만 읽어도 직원이 다음에 할 일을 아는지 확인한다. 제품·상태가 모호하면 명사를 다시 넣고 30초로 말한다.", "구체적으로 고친 요청문 + 녹음"],
    ],
    assignment: { prompt: "연습용 고객지원 메시지: 어제 산 충전기가 작동하지 않는다. 사실과 원하는 도움을 4문장으로 쓴다.", template: "I bought __ yesterday.\nIt doesn't __.\nCould you __?\nI'd like __, please.", example: "I bought this charger yesterday.\nIt doesn't charge my phone.\nCould you check it?\nI'd like a replacement, please.", checks: ["제품·구매 시점·문제 상태가 있다.", "doesn't 뒤에 동사 원형을 사용했다.", "요청한 확인 또는 대안이 문제와 직접 연결된다."] },
    recovery: "설명이 길어지면 This charger doesn't work. Could you check it? 두 문장으로 줄인다. 이 두 문장을 도움 없이 말한 다음 구매 시점과 원하는 대안을 붙인다. 부정을 놓쳤다면 doesn't가 있는 문장만 다시 듣는다.",
  },
  {
    week: 12,
    title: "초대·취향·일상 대화 이어 가기",
    goal: "초대에 답하고 이유와 후속 질문으로 대화를 이어 간다.",
    concepts: [
      ["대화의 다음 공 넘기기", "반응 → 내 정보 → 질문의 세 단계로 말하면 단답에서 끝나지 않는다. That sounds fun은 재미있겠다는 반응이고 What about you?는 상대에게 같은 주제를 돌려주는 말이다. why는 이유를 묻고 because는 이유를 잇는다."],
      ["정중하게 거절하고 제안하기", "I'd love to, but…는 초대는 고맙지만 어렵다는 표현이다. 어려운 이유 뒤에 How about Sunday?처럼 가능한 대안을 넣는다. 실제로 원하지 않는 약속을 반드시 수락할 필요는 없다. 대안을 제시할 때만 다음 일정을 확인한다."],
    ],
    examples: [["I like quiet cafés because I can read there.", "책을 읽을 수 있어서 조용한 카페를 좋아해요."], ["Would you like to join us on Saturday?", "토요일에 저희와 함께할래요?"], ["I'd love to, but I'm busy. How about Sunday?", "그러고 싶지만 바빠요. 일요일은 어때요?"]],
    practice: [
      ["완성 대화에서 초대·반응·이유·대안·확정 문장을 구분한다. 예문의 because 앞뒤가 어떤 원인 관계인지 적는다.", "대화 기능 표시 + 이유 1줄"],
      ["busy와 Sunday를 듣고 첫 제안이 수락됐는지 거절됐는지 답한다. 공식 말하기의 Showing interest 영상도 선택해 반응 표현 하나만 추가할 수 있다.", "수락/거절 판단 + 후속 일정"],
      ["좋아하는 장소를 말하고 What about you?로 돌려준다. 이후 초대 하나를 거절하고 대안을 내는 6턴 대화를 혼자 또는 파트너와 한다.", "취향+초대 대화 45초 녹음"],
      ["초대 메시지에 답하는 대화 6줄을 쓴다. 이유는 한 문장으로 짧게 쓰고 최종 일정에 시간을 포함한다.", "6줄 대화 초안"],
      ["7–11주의 가격·길·시간·과거·문제 표현 중 가장 어려운 하나를 골라 2문장을 다시 말한다. 이번 대화도 원고 없이 재시도한다.", "최종 대화 + 복습 주제 1개와 재시도 기록"],
    ],
    assignment: { prompt: "토요일 카페 모임 초대를 정중히 거절하고 일요일 대안을 제시하는 6줄 대화를 쓴다.", template: "A: Would you like to __ on __?\nB: I'd love to, but __. How about __?\nA: That works. What time?\nB: __. I like __ because __.\nA: __.\nB: See you __.", example: "A: Would you like to visit a café on Saturday?\nB: I'd love to, but I work on Saturday. How about Sunday?\nA: That works. What time?\nB: Two in the afternoon. I like River Café because it is quiet.\nA: Great. Let's meet there at two on Sunday.\nB: See you on Sunday.", checks: ["거절에 짧은 이유와 가능한 대안이 있다.", "because로 연결한 취향의 이유가 이해된다.", "마지막 두 사람이 같은 요일·시각·장소에 합의했다."] },
    recovery: "말이 멈추면 반응 That sounds fun, 이유 I'm busy, 질문 How about Sunday? 세 덩어리로 줄인다. 세 덩어리를 먼저 녹음하고 장소와 시각을 보탠다. 같은 문제를 두 번 틀리면 해당 일상 주차의 예문으로 돌아간다.",
  },
  {
    week: 13,
    title: "짧은 글의 요점과 세부 정보",
    goal: "모르는 단어마다 멈추지 않고 짧은 글의 목적과 핵심 정보를 찾는다.",
    concepts: [
      ["요점 먼저 읽기", "요점은 글이 가장 전달하려는 내용이다. 첫 읽기에는 누가·무엇을·왜 쓰는지만 찾고, 두 번째에는 날짜·장소 같은 세부를 찾는다. 모든 단어를 번역하기 전에 제목과 첫 문장, 반복 단어를 단서로 쓴다."],
      ["가리키는 말과 연결어", "it/they/this는 앞의 물건·사람·내용을 가리킬 수 있다. 바로 앞 명사만 기계적으로 고르지 말고 뜻이 맞는지 확인한다. because는 이유, but은 반대 흐름이다. 모르는 단어가 답에 필요할 때만 사전으로 확인한다."],
    ],
    examples: [["The library will close at five today because staff have a meeting.", "직원 회의 때문에 오늘 도서관은 5시에 문을 닫을 예정이에요."], ["Please return books before four. You can leave them at the front desk.", "4시 전에 책을 반납해 주세요. 안내 데스크에 두어도 돼요."], ["The reading room is small, but it is quiet.", "열람실은 작지만 조용해요."]],
    practice: [
      ["위 예문 3개를 하나의 안내문으로 읽는다. 첫 읽기는 사전 없이 목적 1줄, 두 번째는 닫는 시각·반납 시각·반납 장소를 찾는다.", "목적 1줄 + 핵심 정보 3개"],
      ["안내문에서 five와 four, because 뒤 이유를 듣는다. 읽어서 찾은 정보와 들은 정보가 같은지 대조한다.", "듣기 핵심 정보 3개 + 대조 표시"],
      ["친구에게 도서관 안내를 30초로 전달한다. 원문을 그대로 외우기보다 닫는 시간과 해야 할 일을 먼저 말한다.", "요점 전달 녹음 + 친구 역할 질문 1개"],
      ["주간 양식에 목적, 시각 두 개, 장소, them과 it이 가리키는 말을 기록한다. 마지막에 친구에게 보낼 2문장 메시지를 쓴다.", "독해 기록 + 전달 메시지 2문장"],
      ["답마다 근거가 되는 원문 구절에 밑줄을 긋는다. 네 시와 다섯 시를 바꿔 쓴 곳이 없는지 확인하고 메시지를 고친다.", "근거 표시 원문 + 최종 독해 기록"],
    ],
    assignment: { prompt: "이 주의 도서관 안내문(예문 3개)을 읽고 아래 독해 기록과 친구에게 보낼 메시지를 완성한다. 닫는 시간과 반납 기한을 구별한다.", template: "Purpose: __\nClosing time: __\nReturn books before: __\nReturn place: __\nThem refers to: __ / It refers to: __\nMessage: __. __.", example: "Purpose: Explain today's library hours and book returns.\nClosing time: five today\nReturn books before: four\nReturn place: the front desk\nThem refers to: books / It refers to: the reading room\nMessage: The library closes at five today. Please return books before four at the front desk.", checks: ["목적과 세부 정보의 근거를 원문에서 각각 가리켰다.", "닫는 시각 five와 반납 기한 four를 구별했다.", "them=books, it=reading room을 연결하고 전달문에 없는 사실을 추가하지 않았다."] },
    recovery: "모르는 단어가 많으면 먼저 숫자와 장소 명사만 찾는다. 문장마다 누가/무엇이 + 무엇을 한다로 나눈 뒤 because 이후를 이유로 따로 읽는다. 대명사가 막히면 them 대신 books를 넣어 뜻이 통하는지 확인한다.",
  },
  {
    week: 14,
    title: "문장 다섯 개로 문단 만들기",
    goal: "한 가지 중심 생각을 이유·예시와 연결한 짧은 문단을 쓴다.",
    concepts: [
      ["문단의 중심", "문단은 같은 중심 생각을 설명하는 문장 묶음이다. 첫 문장에서 하고 싶은 말을 정하고 이유 → 구체적인 예 → 마무리를 붙인다. 책을 좋아한다는 글에 갑자기 교통 정보를 넣으면 중심이 흐려진다."],
      ["이유와 예시 연결", "because는 이유를, for example은 예시를 안내한다. 마지막 문장은 앞의 말을 다른 방식으로 정리한다. 어려운 동의어를 억지로 찾기보다 같은 대상을 분명히 쓰는 편이 좋다. 초안은 내용, 두 번째 읽기는 문법을 확인한다."],
    ],
    examples: [["I prefer studying in the morning because my room is quiet.", "방이 조용해서 아침에 공부하는 편을 좋아해요."], ["For example, I can read for twenty minutes before breakfast.", "예를 들어 아침 식사 전에 20분 동안 읽을 수 있어요."], ["This small routine helps me start the day calmly.", "이 작은 습관이 하루를 차분하게 시작하도록 도와줘요."]],
    practice: [
      ["완성 예시의 다섯 문장을 중심 생각·이유·예시·추가 설명·마무리로 표시한다. 각 문장이 같은 주제를 설명하는지 적는다.", "문장 역할 5개 표시"],
      ["because와 for example 앞뒤에서 잠깐 쉬는 지점을 듣는다. 예문을 따라 말하며 의미 덩어리 두 개를 표시한다.", "끊어 읽기 표시 + 이유/예시 듣기 메모"],
      ["좋아하는 학습 시간이나 장소를 정하고 주장 1개와 이유 1개를 30초로 말한다. 왜냐고 질문받는 역할을 넣는다.", "주장·이유 녹음 + 추가 답 1문장"],
      ["주간 빈 양식에 메모를 먼저 넣고 다섯 문장으로 옮긴다. 이유를 보여주는 실제 작은 사례 하나를 쓴다.", "5칸 메모 + 5문장 문단 초안"],
      ["각 문장을 읽고 중심 생각과 관계없는 문장 하나가 있는지 확인한다. because와 예시가 연결되는지 고치고 소리 내 읽는다.", "수정 문단 + 바꾼 이유 2개"],
    ],
    assignment: { prompt: "내게 잘 맞는 학습 시간 또는 장소를 소개하는 5문장 문단을 쓴다. 의견·이유·구체 예·보충·마무리를 한 문단으로 연결한다.", template: "I prefer __.\nThis works for me because __.\nFor example, __.\nI also __.\nThis routine __.", example: "I prefer studying in the morning.\nThis works for me because my room is quiet.\nFor example, I read one short message before breakfast.\nI also write two sentences about my plans.\nThis routine helps me start the day calmly.", checks: ["첫 문장에 선택한 시간 또는 장소가 있다.", "이유를 보여주는 구체적인 행동 예시가 있다.", "다섯 문장이 같은 주제에 연결되고 바꾼 곳 2개를 설명했다."] },
    recovery: "다섯 문장이 막히면 '나는 아침이 좋다 / 조용하다 / 메시지 한 개를 읽는다' 세 메모만 만든다. 영어 3문장으로 옮긴 후 보충과 마무리를 추가한다. 이유와 예시가 반복되면 예시에 시간·행동을 하나 더 넣는다.",
  },
  {
    week: 15,
    title: "사건의 순서와 짧은 경험 글",
    goal: "시작·문제·행동·결과가 있는 경험을 시간 순서로 쓴다.",
    concepts: [
      ["순서를 보여주는 말", "first, then, finally는 처음·그다음·마지막의 길잡이다. 사건을 언제 시작했는지 먼저 쓰면 읽는 사람이 따라간다. 과거 이야기에서는 went, checked처럼 끝난 행동의 형태를 유지한다."],
      ["문제에서 결과까지", "경험 글은 행동을 나열하는 것에서 한 걸음 더 나아가 문제 → 내가 한 일 → 결과를 보여준다. so는 그래서라는 결과 연결어다. 결과를 꾸며낼 필요 없이 I arrived late처럼 작은 사실을 쓰면 된다."],
    ],
    examples: [["Last Monday, I missed the bus, so I walked to the station.", "지난 월요일 버스를 놓쳐서 역까지 걸었어요."], ["First, I checked the map. Then I called my friend.", "먼저 지도를 확인했어요. 그다음 친구에게 전화했어요."], ["Finally, we met at the café. I felt relieved.", "마침내 카페에서 만났어요. 안심이 됐어요."]],
    practice: [
      ["예문을 시간 순서대로 읽고 문제·행동·결과에 밑줄을 긋는다. 자기 경험은 한국어 사건 메모 4개로 적는다.", "사건 순서표 + 내 경험 메모 4개"],
      ["first/then/finally를 듣고 번호를 적는다. 글을 가린 채 어떤 문제가 있었는지와 결과가 무엇인지 한국어로 말한다.", "들은 사건 순서 + 문제·결과 답"],
      ["사건 메모만 보고 40초 이야기를 말한다. 상대 역할로 What happened next?를 묻고 다음 행동을 답한다.", "이야기 40초 + 후속 질문·답"],
      ["양식으로 경험 글 6문장을 쓴다. 모르는 과거 동사는 한두 개만 사전에서 확인하고 나머지는 배운 동사를 쓴다.", "6문장 경험 초안 + 확인한 과거형"],
      ["문장 순서를 섞었다가 시간 단서로 원래대로 배열한다. 결과가 앞선 행동과 연결되는지 확인하고 과거형을 고친다.", "최종 경험문 + 사건 번호 1–6"],
    ],
    assignment: { prompt: "약속에 가던 날 생긴 작은 문제를 6문장으로 쓴다. 사실 또는 가상임을 구분해 기록한다.", template: "Last __, I __.\nI __, so __.\nFirst, I __.\nThen, I __.\nFinally, __.\nI felt __.", example: "Last Monday, I went to meet a friend.\nI missed the bus, so I walked to the station.\nFirst, I checked the map.\nThen, I called my friend.\nFinally, we met at the café.\nI felt relieved.", checks: ["시작 시점·문제·행동·결과를 각각 찾을 수 있다.", "first/then/finally가 실제 사건 순서와 맞는다.", "과거 행동의 동사 형태를 확인하고 녹음과 사건 순서를 대조했다."] },
    recovery: "과거형 때문에 이야기를 못 쓰면 먼저 사건을 한국어 네 칸에 적는다. I went / I checked / I called / We met 네 문장으로 옮기고 시간·이유·느낌을 덧붙인다. 사건 순서가 혼란스러우면 문법 수정 전에 번호부터 고친다.",
  },
  {
    week: 16,
    title: "정보 비교와 근거 있는 추천",
    goal: "두 선택지의 조건을 비교해 목적에 맞는 추천을 쓴다.",
    concepts: [
      ["비교하는 문장", "비교급은 둘 중 더 어떤지를 나타낸다. cheap→cheaper, quiet→quieter처럼 -er를 붙이고 expensive처럼 긴 말은 more expensive를 쓴다. than은 비교 대상을 연결한다. better는 good의 비교 형태다. 이번 예문의 형태만 먼저 익힌다."],
      ["기준을 정한 추천", "추천은 무엇이 더 좋다는 말만으로 부족하다. 가격·거리·조용함 중 목적에 중요한 기준을 정하고 숫자나 조건을 근거로 든다. cheaper와 closer가 다른 선택지를 가리킬 수 있으므로 장점과 단점을 분리해서 읽는다."],
    ],
    examples: [["Café A costs £3 per drink and is ten minutes away. Café B costs £5 and is two minutes away.", "A 카페는 음료당 3파운드이고 10분 거리예요. B 카페는 5파운드이고 2분 거리예요."], ["Café A is cheaper than Café B, but Café B is closer.", "A 카페가 B 카페보다 저렴하지만 B 카페가 더 가까워요."], ["For a short break, I recommend Café B because it is close.", "짧은 휴식에는 가까운 B 카페를 추천해요."]],
    practice: [
      ["A와 B의 가격·거리를 표에 적는다. 단순 수치와 추천자의 의견에 각각 표시한다.", "가격·거리 비교표 + 사실/의견 표시"],
      ["three/five와 ten/two가 어떤 카페의 어떤 수치인지 듣고 짝짓는다. 숫자만 맞고 대상이 틀리지 않았는지 확인한다.", "카페-수치 듣기 표"],
      ["가격을 우선하는 친구와 시간을 우선하는 친구에게 각각 20초 추천한다. 두 추천이 달라진 이유를 말한다.", "서로 다른 목적의 추천 녹음 2개"],
      ["양식으로 5문장 추천문을 쓴다. 선택 이유와 선택하지 않은 쪽의 장점 하나를 포함한다.", "5문장 추천 초안"],
      ["더 저렴하다·더 가깝다는 판단을 원래 수치와 대조한다. 목적과 추천이 어긋나면 문장을 고치고 30초로 요약한다.", "근거를 표시한 최종 추천문"],
    ],
    assignment: { prompt: "10분짜리 휴식을 위한 카페를 추천한다. 예문에 있는 가격과 거리만 근거로 5문장을 쓴다.", template: "We need __.\nCafé A is __ than Café B.\nCafé B is __.\nI recommend __ because __.\nThe disadvantage is __.", example: "We need a place for a short break.\nCafé A is cheaper than Café B.\nCafé B is closer to us.\nI recommend Café B because it is only two minutes away.\nThe disadvantage is the higher price.", checks: ["가격과 거리 수치를 반대로 사용하지 않았다.", "than으로 비교 대상이 분명한 문장을 하나 썼다.", "목적에 맞는 추천 이유와 불리한 점을 각각 하나 적었다."] },
    recovery: "비교 문장이 막히면 A £3 / B £5처럼 표부터 완성한다. A is cheaper than B 한 문장을 말한 뒤 거리 문장을 더한다. 추천 근거를 못 고르면 '시간이 가장 중요'처럼 기준 하나만 먼저 정한다.",
  },
  {
    week: 17,
    title: "의견·이유·다른 관점",
    goal: "의견과 사실을 구별하고 이유와 반대 관점을 포함한 글을 쓴다.",
    concepts: [
      ["의견임을 표시하기", "I think, In my experience는 생각이나 경험의 범위를 드러낸다. Remote work is always better처럼 누구에게나 맞는 사실로 단정하기보다 I work better at home처럼 내 경험을 구체적으로 쓴다. because 뒤에는 왜 그런지 설명한다."],
      ["다른 관점 인정", "however는 앞과 다른 관점으로 넘어가는 표지다. I see your point는 상대의 관점을 이해한다는 뜻이며 반드시 동의한다는 뜻은 아니다. 의견 → 이유 → 예 → 다른 측면 → 내 결론으로 쓰면 한쪽 주장만 나열하지 않게 된다."],
    ],
    examples: [["I think short study sessions work well because I can focus.", "집중할 수 있어서 짧은 학습 시간이 효과적이라고 생각해요."], ["However, a longer session can be useful for a big project.", "하지만 큰 프로젝트에는 더 긴 시간이 유용할 수 있어요."], ["I see your point. In my experience, a clear goal matters more.", "말씀하신 관점을 이해해요. 제 경험으로는 분명한 목표가 더 중요해요."]],
    practice: [
      ["예문에서 의견 표시와 이유, 다른 관점을 찾는다. 완성 예시의 주장에 동의하는지 한국어로 이유 한 줄을 쓴다.", "의견 구조 표시 + 내 반응"],
      ["because 앞뒤와 however 이후가 어떻게 달라지는지 듣는다. 동의·다른 관점에 해당하는 내용을 각각 한 줄 적는다.", "이유 1개 + 다른 관점 1개 듣기 메모"],
      ["짧은 학습이 좋은지 30초로 말하고 스스로 반대 역할을 맡아 긴 학습의 장점을 말한다. I see your point로 응답한다.", "찬성·다른 관점·응답 녹음"],
      ["주간 양식에 의견, 이유, 경험 예시, 다른 측면, 결론을 적는다. always/never로 과하게 단정한 곳을 찾아 범위를 좁힌다.", "5문장 의견 초안 + 단정 표현 수정"],
      ["이유와 예시가 주장을 뒷받침하는지 선으로 연결한다. 다른 관점을 삭제하지 않고 결론에서 내 선택을 분명히 한다.", "연결 근거가 표시된 최종 의견문"],
    ],
    assignment: { prompt: "'매일 짧게 공부하기'에 관한 의견을 5문장으로 쓴다. 내 이유·작은 경험·다른 방식의 장점을 함께 적는다.", template: "I think __.\nThis works for me because __.\nFor example, __.\nHowever, __.\nFor my current goal, I prefer __.", example: "I think short daily sessions are useful.\nThis works for me because I can focus for thirty minutes.\nFor example, I wrote four sentences yesterday.\nHowever, longer sessions can help with a big writing task.\nFor my current goal, I prefer short daily practice.", checks: ["I think 또는 경험 범위가 드러나는 표현이 있다.", "이유와 구체 예시를 각각 가리킬 수 있다.", "however 뒤에 다른 방식의 장점이 있으며 결론에 내 선택이 있다."] },
    recovery: "의견이 떠오르지 않으면 14주 문단 주제를 다시 쓴다. 이유는 내 경험 한 개로 좁히고 상대 방식의 장점 한 문장만 붙인다. 표현이 복잡해지면 I think / because / however 세 표지로 문장을 나눈다.",
  },
  {
    week: 18,
    title: "요약·바꿔 쓰기·읽고 답하기",
    goal: "원문의 핵심을 짧게 요약하고 내 의견과 구별해 답한다.",
    concepts: [
      ["요약은 핵심을 줄이는 일", "요약은 원문보다 짧게 핵심만 남기는 글이다. 누가·무엇을·언제·왜 중 이번 목적에 필요한 것을 고르고, 숫자·기한은 바꾸지 않는다. 원문을 읽고 핵심어만 메모한 다음 글을 덮고 다시 쓰면 긴 문장을 그대로 옮기는 습관을 줄일 수 있다."],
      ["바꿔 쓰기와 출처", "바꿔 쓰기는 의미를 유지하며 쉬운 내 문장으로 다시 표현하는 것이다. 동의어만 치환하지 말고 문장을 나누거나 핵심 순서를 바꾼다. The notice says…는 원문 내용, I think…는 내 의견이다. 다른 글을 사용하면 제목과 링크를 기록한다. 이번 원문은 이 수업의 창작 공지다."],
    ],
    examples: [["The community centre will run a free reading group from 10 November. It will meet online every Tuesday at 19:00 KST.", "지역 센터는 11월 10일부터 무료 독서 모임을 열 예정이에요. 매주 화요일 한국 시간 19시에 온라인으로 만나요."], ["Beginners are welcome. Please register by 8 November so the organiser can send the meeting link.", "초보자도 환영해요. 진행자가 모임 링크를 보낼 수 있도록 11월 8일까지 신청해 주세요."], ["The notice says the online reading group is free. I think the evening time is convenient.", "공지에 따르면 온라인 독서 모임은 무료예요. 저는 저녁 시간이 편리하다고 생각해요."]],
    practice: [
      ["예문 앞 두 개를 공지 원문으로 읽고 모임 목적·시작일·요일·시간·신청 기한을 적는다. 세 번째는 원문 자체가 아니라 응답 예시임을 구분한다.", "공지 정보 5개 + 원문/응답 구분"],
      ["November의 날짜 두 개와 19:00을 듣고 적는다. 시작일과 신청 기한을 혼동하지 않았는지 원문으로 확인한다.", "시작일·기한·시간 듣기 기록"],
      ["핵심어 메모만 보고 30초로 공지를 설명한다. 마지막에 I think로 시작하는 내 반응을 한 문장 덧붙인다.", "공지 요약과 의견이 구분된 녹음"],
      ["주간 양식에 3문장 요약과 1문장 반응을 쓴다. 원문을 먼저 가리고 작성한 후 날짜를 대조한다.", "요약 3문장 + 반응 1문장 초안"],
      ["원문에 없는 정보가 요약에 들어갔는지 검사한다. 13–17주 체크에서 약한 항목 하나를 선택해 이번 글에서 고친다.", "최종 요약 + 출처 메모 + 수정 근거"],
    ],
    assignment: { prompt: "이 주의 창작 공지(첫째·둘째 예문)를 읽고 3문장으로 요약한다. 이어 내 의견을 1문장 쓰고 출처를 기록한다.", template: "Source: __\nThe notice is about __.\nThe group starts __ and meets __.\nPlease register __.\nI think __.", example: "Source: Week 18 original community-centre notice.\nThe notice is about a free online reading group for beginners.\nThe group starts on 10 November and meets on Tuesdays at 19:00 KST.\nPlease register by 8 November to receive the link.\nI think the evening time is convenient.", checks: ["요약에 무료·온라인·초보자라는 핵심 조건이 남아 있다.", "시작일 10일, 신청 기한 8일, 모임 시각 19시를 원문과 대조했다.", "I think 문장만 내 의견이며 요약에 새 사실을 추가하지 않았다."] },
    recovery: "요약이 원문만큼 길면 날짜·장소·해야 할 일만 먼저 남긴다. 한 문장이 너무 길면 두 개로 나눈다. 날짜를 틀렸다면 문장 전체를 다시 외우지 말고 시작/신청 두 칸을 대조한 뒤 고친다.",
  },
  {
    week: 19,
    title: "해 본 일과 아직 못 해 본 일",
    goal: "경험과 구체적인 과거 사건을 구분해 읽고 말하며 개인 경험 글을 쓴다.",
    concepts: [
      ["현재완료의 경험", "have/has + 과거분사는 지금까지 해 본 경험을 말할 수 있다. I have visited Jeju는 제주에 가 본 적 있다는 뜻이다. 과거분사는 이 구조에서 쓰는 동사 형태이며 visit→visited, eat→eaten처럼 단어마다 다르다. Have you ever…?는 지금까지 한 번이라도 해 봤는지 묻고 I have never…는 한 번도 없다는 뜻이다."],
      ["경험과 과거 시점", "경험을 꺼낸 뒤 구체적인 때를 말할 때는 과거형을 쓴다. I've tried camping. I went last summer.처럼 나눈다. yesterday, last year와 함께 특정 사건을 말할 때는 I tried를 쓴다. 짧게 말할 때 I've는 I have를 줄인 말이다."],
    ],
    examples: [["Have you ever tried camping? Yes, I have.", "캠핑을 해 본 적 있나요? 네, 있어요."], ["I went camping last summer. We cooked by the lake.", "지난여름 캠핑을 갔어요. 호숫가에서 요리했어요."], ["I've never slept in a tent, but I'd like to try it.", "텐트에서 자 본 적은 없지만 해 보고 싶어요."]],
    practice: [
      ["예문에서 지금까지의 경험과 날짜가 있는 과거 사건을 구분한다. 자기 경험은 해 봄/아직 안 해 봄 두 칸에 세 가지씩 적는다.", "경험/과거 표시 + 내 경험 목록"],
      ["Have you ever와 I've never의 긍정·부정을 듣는다. last summer가 들리면 구체 사건으로 표시하고 원문과 비교한다.", "경험 여부·시점 듣기 기록"],
      ["Have you ever…?로 세 가지 경험을 묻고 Yes, I have/No, I haven't로 답한다. 해 본 것은 언제였는지 과거형으로 한 문장 더 말한다.", "경험 질문·답 3쌍 + 과거 세부 1개 녹음"],
      ["양식에 실제 경험 한 가지를 5문장으로 쓴다. 처음에는 경험 여부, 중간에는 구체적인 과거 사건, 끝에는 해 보고 싶은 일을 쓴다.", "5문장 경험 글 초안"],
      ["have 뒤 동사 형태를 예문과 대조한다. last summer가 있는 문장에 현재완료를 잘못 넣었다면 과거형으로 고치고 다시 말한다.", "수정 경험 글 + 경험/과거 대조 녹음"],
    ],
    assignment: { prompt: "여행·음식·취미 중 하나를 골라 해 본 경험과 구체적인 기억, 아직 못 해 본 일을 5문장으로 쓴다. 사실 대신 상상을 쓰면 '상상 연습'이라고 표시한다.", template: "I've __.\nI __ last __.\nWe/I __.\nI've never __.\nI'd like to __.", example: "I've tried camping.\nI went to a lake last summer.\nWe cooked dinner outside.\nI've never slept in a tent in winter.\nI'd like to try it one day.", checks: ["지금까지의 경험에 have + 과거분사를 썼다.", "구체적인 과거 시점 문장에는 과거형을 썼다.", "해 본 일과 안 해 본 일이 구분되고 녹음에도 같은 정보가 있다."] },
    recovery: "과거분사가 어렵다면 tried와 visited 두 개로만 시작한다. I've tried camping / I tried camping last summer를 나란히 쓰고 의미 차이를 말한다. 경험이 없으면 I've never tried…와 I'd like to… 두 문장부터 늘린다.",
  },
  {
    week: 20,
    title: "좋아하는 사람·장소·작품을 자세히",
    goal: "수식하는 문장을 붙여 관심 대상의 특징을 구체적으로 설명한다.",
    concepts: [
      ["관계절로 명사 설명하기", "관계절은 명사 뒤에 짧은 설명 문장을 붙이는 방법이다. a café that serves good tea는 '좋은 차를 내는 카페'다. 사람은 who, 사물은 that을 써서 시작해 본다. I know a friend who likes hiking처럼 who 뒤에는 그 사람이 하는 행동을 둔다."],
      ["장소와 이유 연결", "a place where I can read는 '내가 읽을 수 있는 장소'다. where 뒤에는 I can read처럼 누가 무엇을 하는지 갖춘 문장을 쓴다. 처음에는 두 문장으로 설명한 뒤 연결한다. 반복해서 설명하지 않아도 뜻이 분명한지 읽어 본다."],
    ],
    examples: [["I have a friend who makes short films.", "짧은 영화를 만드는 친구가 있어요."], ["This is a café that serves herbal tea.", "이곳은 허브차를 내는 카페예요."], ["It's a place where I can read quietly.", "조용히 책을 읽을 수 있는 장소예요."]],
    practice: [
      ["예문에서 설명받는 명사와 그 설명을 선으로 연결한다. 완성 예시에서 장소, 음료, 활동을 찾아 세 칸에 적는다.", "명사-설명 연결 + 장소 정보표"],
      ["who/that/where 다음의 내용을 듣고 사람·사물·장소 중 무엇을 설명하는지 적는다. 핵심 명사를 놓쳤다면 그 구간만 다시 듣는다.", "설명 대상 3개 + 특징 듣기 기록"],
      ["좋아하는 사람·물건·장소를 하나씩 설명한다. 처음에는 두 문장, 두 번째에는 who/that/where를 써서 이어 말한다.", "두 문장→관계절 변형 3쌍 녹음"],
      ["좋아하는 장소나 작품을 5문장으로 쓴다. 관계절을 최소 두 개 넣되 길어져 이해가 어려우면 나머지는 짧은 문장으로 둔다.", "소개 글 5문장 + 관계절 표시"],
      ["who/that/where가 설명하는 명사가 바로 앞에 있는지 확인한다. 원문 없이 내 설명만 듣고 대상을 떠올릴 수 있는지 녹음을 다시 듣는다.", "수정 소개 글 + 대상/특징 확인"],
    ],
    assignment: { prompt: "좋아하는 카페·공원 같은 장소 하나를 5문장으로 소개한다. that/where를 사용한 관계절 두 개와 좋아하는 이유를 넣는다.", template: "My favourite __ is __.\nIt is a __ that __.\nIt is a place where __.\nI usually __ there.\nI like it because __.", example: "My favourite café is Green Cup.\nIt is a café that serves herbal tea.\nIt is a place where I can read quietly.\nI usually visit it on Sunday mornings.\nI like it because the small garden is peaceful.", checks: ["소개하는 대상과 구체적인 특징이 있다.", "관계절 두 개가 각각 바로 앞 명사를 설명한다.", "관계절을 원래 두 문장으로 나눠도 같은 뜻이 된다."] },
    recovery: "관계절에서 막히면 This is a café. It serves tea.처럼 두 문장으로 되돌린다. 두 번째 문장의 It을 that으로 바꾸어 붙인다. where는 장소에만 써 보고 긴 문장 하나를 만드는 데 집착하지 않는다.",
  },
  {
    week: 21,
    title: "조건·가정과 나만의 선택",
    goal: "가능한 계획과 상상 상황을 구분해 조건과 이유를 설명한다.",
    concepts: [
      ["가능한 미래 조건", "If it rains, I will stay home은 비가 오면 집에 있겠다는 현실 가능한 계획이다. if절에는 현재형, 결과에는 will + 동사 원형을 쓴다. if절은 조건을 말하는 문장 부분이다. If I have time, I will read.처럼 가까운 계획부터 연습한다."],
      ["상상하는 조건", "If I had more time, I would learn the guitar는 지금과 다른 상황을 상상하는 말이다. if + 과거형, would + 원형 형태를 쓴다. 여기의 had는 꼭 과거 사건을 뜻하지 않고 상상과 현실의 거리를 나타낸다. 이번에는 had/lived 두 형태로 연습한다."],
    ],
    examples: [["If it rains tomorrow, I'll visit the museum.", "내일 비가 오면 박물관에 갈 거예요."], ["If the weather is clear, we'll have a picnic.", "날씨가 맑으면 소풍을 갈 거예요."], ["If I lived near the sea, I would walk on the beach every day.", "바다 근처에 산다면 매일 해변을 걸을 텐데요."]],
    practice: [
      ["예문을 현실적인 내일 계획과 상상으로 나눈다. if절의 동사와 결과절의 will/would를 짝지어 표시한다.", "현실/상상 분류 + 문장 형태 표시"],
      ["will과 would를 듣고 두 계획의 조건을 메모한다. 듣기만으로 판단하기 어렵다면 rains/lived도 함께 확인한다.", "조건·결과 듣기 표"],
      ["주말에 비가 올 때와 맑을 때의 계획을 말한다. 그다음 살고 싶은 장소 하나를 정해 If I lived…로 상상한다.", "현실 계획 2개 + 상상 1개 녹음"],
      ["양식으로 조건이 다른 계획 두 개와 상상 한 개를 쓴다. 각각 이유를 붙여 5문장으로 만든다.", "5문장 조건·선택 글"],
      ["내일 계획에는 if + 현재형, 상상에는 if + 과거형이 있는지 대조한다. 조건을 가리고 결과만 보아도 어떤 상황인지 설명해 본다.", "수정 글 + 조건 복원 기록"],
    ],
    assignment: { prompt: "현실적인 주말 계획 2문장과 이유 1문장, 살고 싶은 장소에 대한 상상과 이유 2문장을 쓴다.", template: "If __ tomorrow, I will __.\nIf __, I will __.\nI prefer __ because __.\nIf I lived __, I would __.\nThat would be __ because __.", example: "If it rains tomorrow, I will visit the museum.\nIf the weather is clear, I will have a picnic.\nI prefer the picnic because I enjoy being outside.\nIf I lived near the sea, I would walk on the beach every day.\nThat would be relaxing because I like the sound of waves.", checks: ["현실 계획에서 if + 현재형과 will + 원형을 짝지었다.", "상상에서 if + 과거형과 would + 원형을 짝지었다.", "두 종류의 문장이 어떤 상황을 말하는지 한국어로 구별했다."] },
    recovery: "두 형태가 섞이면 If it rains, I will stay home 한 문장만 완성한다. 다음 날 If I had time, I would read로 상상 하나를 비교한다. 처음에는 두 조건문을 한 문장에 겹치지 말고 각각 쓴다.",
  },
  {
    week: 22,
    title: "짧은 매체 글과 후기 이해하기",
    goal: "짧은 소개·후기를 읽고 사실·평가·내 반응을 구별해 쓴다.",
    concepts: [
      ["수동태로 대상 먼저 보기", "수동태는 행동을 받은 대상부터 말하는 구조다. Volunteers made the film을 The film was made by volunteers로 바꾸면 영화에 초점을 둔다. be + 과거분사 형태이고, 과거 이야기는 was/were를 쓴다. by 뒤에 누가 했는지를 붙일 수 있다."],
      ["사실과 후기 구별", "The film is twelve minutes long은 길이에 대한 정보, The ending is moving은 감상이다. 후기에서 says는 누군가의 말을 소개한다. The reviewer says the story is simple.처럼 출처를 남기면 타인의 평가와 내 생각이 섞이지 않는다. 이번 창작 매체 글은 실제 작품의 평점 정보가 아니다."],
    ],
    examples: [["River Lights is a twelve-minute film. It was made by local volunteers.", "River Lights는 12분짜리 영화예요. 지역 자원봉사자들이 만들었어요."], ["It follows a child who looks for a lost dog. The reviewer says the ending is moving.", "잃어버린 개를 찾는 아이의 이야기를 따라가요. 평자는 결말이 감동적이라고 말해요."], ["I haven't seen it yet, but I'd like to watch it because I enjoy simple stories.", "아직 보지 못했지만 단순한 이야기를 좋아해서 보고 싶어요."]],
    practice: [
      ["첫 두 예문을 짧은 매체 소개로 읽고 작품 정보·줄거리·평가를 구분한다. 세 번째 문장은 별도 독자의 반응임을 표시한다.", "사실/줄거리/평가/반응 분류"],
      ["twelve minutes와 local volunteers를 듣고 작품 길이·제작자를 적는다. moving이 객관적인 정보가 아니라 평가라는 점도 확인한다.", "작품 정보 2개 + 평가 표현 1개 듣기 메모"],
      ["작품을 아직 보지 않은 사람 역할로 소개하고 볼지 말지 이유를 말한다. 이미 봤다고 꾸며 말하지 않는다.", "정보·평가·내 반응 40초 녹음"],
      ["주간 양식에 3문장 소개와 2문장 반응을 쓴다. reviewer의 평가를 내 경험처럼 쓰지 않고 출처를 표시한다.", "소개·반응 5문장 초안"],
      ["작품 길이와 제작자를 원문과 대조한다. was made 문장을 능동태로 되돌려 뜻이 같은지 확인하고 과장한 감상을 고친다.", "최종 소개·반응 + 능동/수동 변형 1쌍"],
    ],
    assignment: { prompt: "이 주의 창작 영화 소개(첫째·둘째 예문)를 3문장으로 요약하고 내 반응을 2문장 쓴다. 직접 보지 않았다는 사실을 유지한다.", template: "Source: __\n__ is a __-minute film.\nIt was made by __ and follows __.\nThe reviewer says __.\nI haven't __ yet.\nI'd like to __ because __.", example: "Source: Week 22 original film introduction.\nRiver Lights is a twelve-minute film.\nIt was made by local volunteers and follows a child who looks for a lost dog.\nThe reviewer says the ending is moving.\nI haven't seen the film yet.\nI'd like to watch it because I enjoy simple stories.", checks: ["길이·제작자·줄거리가 원문과 같다.", "수동태 be + 과거분사 문장을 능동태로 바꿔 뜻을 설명했다.", "평자의 평가와 아직 보지 않은 내 반응이 구분된다."] },
    recovery: "매체 글이 어렵다면 길이·만든 사람·줄거리 세 칸만 먼저 채운다. 수동태는 Volunteers made it / It was made by volunteers 한 쌍으로 연습한다. 모르는 작품을 사용하면 원문을 먼저 저장하고 실제로 본 경험과 들은 평가를 나눈다.",
  },
  {
    week: 23,
    title: "자연스러운 대화와 구동사",
    goal: "자주 쓰는 구동사를 문맥에서 이해하고 대화가 끊기면 다시 연결한다.",
    concepts: [
      ["구동사는 덩어리로", "구동사는 동사와 짧은 말이 합쳐져 하나의 뜻을 만드는 표현이다. find out은 알아내다, look up은 사전 등에서 찾아보다, run out of는 다 써서 없다는 뜻이다. 각 단어를 따로 번역하면 뜻이 어긋날 수 있으므로 상황과 함께 익힌다."],
      ["어순과 대화 복구", "look up a word와 look a word up은 가능하지만 it으로 바꾸면 look it up처럼 사이에 둔다. run out of it은 of 뒤에 it을 둔다. 말이 막히면 What I mean is…로 다시 설명하고, 못 알아들으면 Do you mean…?로 확인한다. 모든 구동사의 어순이 같지는 않으므로 이번 세 표현만 연습한다."],
    ],
    examples: [["I didn't know the word, so I looked it up.", "단어를 몰라서 찾아봤어요."], ["We ran out of tea. Could we get some more?", "차가 다 떨어졌어요. 좀 더 살 수 있을까요?"], ["I found out that the café closes early. What I mean is, we should meet before four.", "카페가 일찍 닫는다는 걸 알았어요. 제 말은 4시 전에 만나자는 거예요."]],
    practice: [
      ["예문에서 단어를 찾아본 상황·물건이 떨어진 상황·새로 알게 된 정보를 구별한다. 구동사를 쉬운 한국어 뜻과 짝짓는다.", "구동사-상황 대응표"],
      ["looked it up과 ran out of tea를 하나의 덩어리로 듣는다. it이 무엇을 가리키는지 적고 실제 단어로 되돌려 본다.", "구동사 듣기 메모 + it의 대상"],
      ["차 모임을 계획하며 차가 없는 문제와 카페가 일찍 닫는 정보를 주고받는다. 한 번은 일부러 되묻고 What I mean is로 다시 설명한다.", "복구 표현이 있는 6턴 대화 녹음"],
      ["양식에 모임 계획 대화 6줄을 쓴다. 구동사 두 개와 확인·재설명 표현을 넣고 최종 행동을 정한다.", "대화 6줄 초안"],
      ["구동사에 it을 넣은 문장의 it 위치를 확인하고 명사 버전과 대조한다. 녹음에서 상대 질문에 답하지 않은 부분을 고친 뒤 대화를 다시 한다.", "최종 대화 + 명사/대명사 변형 1쌍"],
    ],
    assignment: { prompt: "차가 떨어졌고 모임 장소의 마감 시각도 확인해야 하는 상황으로 6줄 대화를 쓴다. 구동사 두 개 이상과 되묻기·재설명을 넣는다.", template: "A: We ran out of __.\nB: Let's __. What time does __?\nA: I don't know. I'll look __ up.\nB: Do you mean __?\nA: Yes. What I mean is, __.\nB: Then let's __.", example: "A: We ran out of tea.\nB: Let's meet at the café. What time does it close?\nA: I don't know. I'll look it up.\nB: Do you mean you'll check the closing time?\nA: Yes. What I mean is, we need to check before we choose a time.\nB: Then let's check it and make a plan.", checks: ["구동사 두 개가 각각 상황에 맞는 뜻으로 쓰였다.", "look it up의 대명사 위치가 맞고 it의 대상을 설명할 수 있다.", "되묻기 뒤에 재설명·최종 행동이 이어진다."] },
    recovery: "구동사를 한꺼번에 외우기 어렵다면 look up 하나로 시작한다. look up the word→look it up을 두 번 써 보고 문장으로 말한다. 대화가 끊기면 What I mean is 뒤에 더 쉬운 한 문장을 말하고 나머지 표현은 다음 회차에 넣는다.",
  },
  {
    week: 24,
    title: "나의 관심사로 읽고 쓰고 대화하기",
    goal: "관심 있는 일상 주제에 관해 글을 이해하고 생각을 정리해 말과 글로 표현한다.",
    concepts: [
      ["같은 내용을 읽기·쓰기·말하기로", "통합 과제는 짧은 글의 핵심을 찾아 요약하고 내 생각을 붙인 뒤 대화로 바꾸는 연습이다. 원문 정보와 내 경험·상상을 따로 메모하면 사실을 바꾸지 않으면서 자유롭게 표현할 수 있다. 모든 문법을 억지로 쓰지 말고 의미에 맞는 두 구조를 골라 쓴다."],
      ["24주 이후의 반복", "체크는 이번 결과물의 정보를 점검하는 도구이며 유창함이나 CEFR 등급을 인증하지 않는다. CEFR은 언어 능력을 설명하는 공통 기준이다. 읽기 이해·듣기·말하기 멈춤·쓰기 수정 중 가장 어려운 한 가지를 골라 다음 4주의 반복 목표를 정한다. 첫 녹음과 마지막 녹음의 변화와 남은 어려움을 실제 예로 기록한다."],
    ],
    examples: [["A small neighbourhood garden opens to visitors on Sundays from 10:00 to 16:00. Entry is free.", "작은 동네 정원은 일요일 10시부터 16시까지 방문객에게 열려 있어요. 입장은 무료예요."], ["Visitors can bring a book, but food is not allowed. The garden has a quiet corner where people can read.", "방문객은 책을 가져올 수 있지만 음식은 허용되지 않아요. 정원에는 사람들이 책을 읽을 수 있는 조용한 구석이 있어요."], ["I've never visited this garden. If the weather is clear, I'll go on Sunday because I enjoy reading outside.", "이 정원에는 가 본 적 없어요. 야외에서 읽는 걸 좋아해서 날씨가 맑으면 일요일에 갈 거예요."]],
    practice: [
      ["앞의 두 예문을 원문으로 읽고 개방 요일·시간·요금·할 수 있는 일·안 되는 일을 표로 만든다. 세 번째는 방문 경험이 없는 독자의 반응임을 구분한다.", "원문 정보 5개 + 사실/반응 구분"],
      ["시간 두 개와 food is not allowed의 부정을 듣고 적는다. 잘못 들은 정보 하나를 원문으로 고친 뒤 그 구간만 다시 듣는다.", "듣기 정보표 + 수정 전후 1개"],
      ["친구에게 정원을 소개하고 함께 갈지 60초 대화한다. 내 경험·의견을 넣고 못 알아들은 질문에는 반복 또는 확인을 요청한다.", "정보·의견·확인 질문이 있는 60초 녹음"],
      ["주간 양식으로 요약 3문장과 내 반응 4문장을 쓴다. 현재완료·관계절·조건문 중 의미에 맞는 구조 두 개를 골라 표시한다.", "요약 3문장 + 반응 4문장 초안"],
      ["정보표·글·녹음에서 개방 시간과 음식 규칙이 같은지 대조한다. 1주차 녹음과 비교하고 다음 4주 목표에 빈도와 남길 결과물을 적는다.", "최종 글·녹음 + 비교 기록 + 4주 반복 목표"],
    ],
    assignment: { prompt: "이 주의 창작 정원 안내(첫째·둘째 예문)를 3문장으로 요약하고 내 반응을 4문장 쓴다. 이어 친구와 방문을 의논하는 60초 대화를 녹음한다. 현재완료·관계절·조건문 중 두 가지를 자연스럽게 사용한다.", template: "Source: __\nSummary (3 sentences): __\nMy response (4 sentences): I've __. / I like places where __. / If __, I'll __. / I'd like to __.\nConversation notes: invitation / response / question / confirmation\nWhat changed since Week 1: __\nNext 4 weeks — skill / frequency / saved output: __", example: "Source: Week 24 original garden notice.\nSummary: The garden opens on Sundays from 10:00 to 16:00. Entry is free, and visitors can bring books. Food is not allowed.\nMy response: I've never visited this garden. I like places where I can read quietly. If the weather is clear, I'll go on Sunday. I'd like to invite a friend.\nConversation notes: Would you like to visit the garden? / That sounds good. / Can we bring lunch? / No, food is not allowed, so let's eat before we go.\nWhat changed since Week 1: I can now explain a reason and ask a follow-up question; I still pause when describing the past.\nNext 4 weeks — skill / frequency / saved output: Past stories / three times a week / one 40-second recording each time.", checks: ["영어 요약 3문장이 원문의 개방 시간·요금·음식 규칙을 보존한다.", "내 반응 4문장에 의미가 맞는 문법 구조 두 개가 있고 원문과 내 생각을 구분했다.", "대화 녹음에 상대에게 묻는 질문과 규칙 확인이 있다.", "실제 비교한 변화와 어려움, 다음 4주의 횟수·결과물을 적었다."] },
    recovery: "한 번에 모든 결과물을 만들지 않는다. 1일 정보표 → 2일 듣기 확인 → 3일 대화 → 4일 글 → 5일 대조 순서로 한다. 독해는 13주, 문단은 14주, 요약은 18주, 경험은 19주, 관계절은 20주, 조건문은 21주에서 해당 과제만 다시 하고 통합 글로 돌아온다.",
  },
];

export const englishCourse: LanguageCourse = {
  id: "english",
  name: "영어",
  nativeName: "English",
  lang: "en",
  description: "짧은 글을 읽고 내 생각을 쓰며 듣기와 대화를 이어 가는 24주 영어 과정입니다. 문법·핵심어·자주 쓰는 표현을 하루 35분씩 연습하며, 기초가 낯설면 한 학습 주를 실제 2주 이상으로 나눕니다.",
  startingPoint: "처음이면 1주부터 시작하세요. 이미 배웠다면 6·12·18주 과제를 예시를 가리고 수행하고, 글과 녹음이 모든 체크에 맞는 가장 높은 구간의 다음 주로 이동하세요. 빠진 항목은 해당 구간의 어려운 주제로 돌아가 보완하며, 이 점검은 공인 수준 진단이 아닙니다.",
  outcome: "안내·후기의 핵심을 찾고 경험·의견·상상을 글과 말로 표현하는 연습을 쌓습니다. 익숙하지 않은 주제와 빠른 실제 대화에는 추가 노출과 피드백이 필요합니다.",
  dailyMinutes,
  routine,
  weeks: weeks.map(makeWeek),
  resources: [
    { title: "British Council · A1 Reading", url: "https://learnenglish.britishcouncil.org/free-resources/reading/a1", weeks: [7, 8, 9, 13], guide: "7–9주에는 A restaurant menu와 A study timetable, 13주에는 Text messages to a friend 또는 Holiday home adverts 중 하나를 고릅니다. 해당 수업의 준비 문제 → Reading text → Task 1·2까지만 학습합니다. 확인 질문: 누가 무엇을 해야 하며 숫자·시각·안내 조건의 원문 근거는 어디인가요? 첫 읽기에는 사전 없이 목적 1줄, 두 번째에는 답과 근거를 적으세요." },
    { title: "British Council · A1 Listening", url: "https://learnenglish.britishcouncil.org/free-resources/listening/a1", weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9], guide: "1–6주는 Meeting other students, 7주는 Ordering in a café, 8주는 Finding the library, 9주는 Booking a table을 사용합니다. 준비 문제를 한 뒤 음성을 두 번 듣고 Transcript로 확인하고 Task 1·2를 풉니다. 확인 질문: 이름·주문·장소·시각·수량 중 무엇을 들었고 무엇을 대본에서 처음 알았나요? 놓친 한 구간을 다시 듣고 기록하세요." },
    { title: "British Council · A2 Writing", url: "https://learnenglish.britishcouncil.org/free-resources/writing/a2", weeks: [9, 10, 11, 12, 14, 15], guide: "14주는 A personal profile, 9–12주는 Messaging to make plans와 Messaging to cancel a plan, 15주는 My last holiday를 선택합니다. 준비 문제, 모델 글, Tips, Task 1–3 범위에서 형식을 확인하세요. 확인 질문: 목적·이유·세부 정보가 어떤 순서로 나오나요? 문장을 복사하지 말고 이 과정의 빈 양식에 자기 정보로 다시 쓰고 사실과 시간 표현을 점검합니다." },
    { title: "British Council · A2 Speaking", url: "https://learnenglish.britishcouncil.org/free-resources/speaking/a2", weeks: [8, 11, 12], guide: "12주는 Showing interest와 Talking about personal interests, 8주는 Giving instructions, 11주는 Apologising을 선택합니다. 준비 문제 → 영상 → 유용한 표현을 따라 하는 구간 → 수업의 확인 문제까지 진행합니다. 확인 질문: 상대 반응에 이어 어떤 질문이나 정보를 더했나요? 표현 한 개를 고른 뒤 내 상황으로 바꾼 30초 녹음을 만들고 원본과 억양·멈춤을 비교하세요." },
  ],
};
