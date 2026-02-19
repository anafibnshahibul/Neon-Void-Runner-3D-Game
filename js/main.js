
const apiKey = "AIzaSyCzGLGgXK70RpvTLHTJgqsDSIxgXPnmWeY";
        let scene, camera, renderer, player, grid, obstacles = [], isPlaying = false;
        let score = 0, speed = 0.6, targetX = 0;
        let highScore = localStorage.getItem('neonRunnerBest') || 0;

        // Sound System
        function pcmToWav(pcmBuffer, sampleRate) {
            const buffer = new ArrayBuffer(44 + pcmBuffer.byteLength);
            const view = new DataView(buffer);
            const writeStr = (o, s) => { for (let i=0; i<s.length; i++) view.setUint8(o+i, s.charCodeAt(i)); };
            writeStr(0, 'RIFF'); view.setUint32(4, 36 + pcmBuffer.byteLength, true);
            writeStr(8, 'WAVE'); writeStr(12, 'fmt '); view.setUint32(16, 16, true);
            view.setUint16(20, 1, true); view.setUint16(22, 1, true);
            view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
            view.setUint16(32, 2, true); view.setUint16(34, 16, true);
            writeStr(36, 'data'); view.setUint32(40, pcmBuffer.byteLength, true);
            new Uint8Array(buffer).set(new Uint8Array(pcmBuffer), 44);
            return buffer;
        }

        async function speak(text) {
            try {
                const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${apiKey}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{ parts: [{ text: `Say in a cool, futuristic AI pilot assistant voice: ${text}` }] }],
                        generationConfig: {
                            responseModalities: ["AUDIO"],
                            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Aoede" } } }
                        }
                    })
                });
                const result = await response.json();
                const data = result.candidates[0].content.parts[0].inlineData;
                const rate = parseInt(data.mimeType.match(/rate=(\d+)/)[1]);
                const binary = atob(data.data);
                const bytes = new Uint8Array(binary.length);
                for (let i=0; i<binary.length; i++) bytes[i] = binary.charCodeAt(i);
                const audio = new Audio(URL.createObjectURL(new Blob([pcmToWav(bytes.buffer, rate)], {type:'audio/wav'})));
                audio.play();
            } catch (e) { console.error("Audio error", e); }
        }

        // AI Logic
        async function setAiTarget() {
            const targetScore = parseInt(highScore) + 50;
            const prompt = `Act as a space mission AI. The pilot's high score is ${highScore}. Tell him his new target is ${targetScore} in a short, motivating sentence (max 10 words). English only.`;
            
            try {
                const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`, {
                    method: 'POST',
                    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
                });
                const res = await r.json();
                const txt = res.candidates[0].content.parts[0].text.trim();
                document.getElementById('ai-target-display').innerText = txt;
                speak(txt);
            } catch(e) { 
                const fallback = `Pilot, your target for this mission is ${targetScore} points.`;
                document.getElementById('ai-target-display').innerText = fallback;
                speak(fallback);
            }
        }

        function init() {
            // Update UI with stored high score
            document.getElementById('high-score-val').innerText = highScore;
            document.getElementById('best-val-start').innerText = highScore;
            setAiTarget();

            scene = new THREE.Scene();
            scene.fog = new THREE.FogExp2(0x02020a, 0.02);

            camera = new THREE.PerspectiveCamera(65, window.innerWidth/window.innerHeight, 0.1, 1000);
            camera.position.set(0, 4, 12);

            renderer = new THREE.WebGLRenderer({ antialias: true });
            renderer.setSize(window.innerWidth, window.innerHeight);
            renderer.setClearColor(0x02020a);
            document.getElementById('game-container').appendChild(renderer.domElement);

            const light = new THREE.PointLight(0xffffff, 1.5, 100);
            light.position.set(0, 10, 5);
            scene.add(light);
            scene.add(new THREE.AmbientLight(0x404040));

            grid = new THREE.GridHelper(400, 60, 0xaa00ff, 0x220033);
            scene.add(grid);

            // Ship
            player = new THREE.Group();
            const body = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.5, 4), new THREE.MeshPhongMaterial({ color: 0x00ffff, emissive: 0x004444 }));
            body.rotation.x = Math.PI / 2;
            player.add(body);
            const wings = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.1, 1.2), new THREE.MeshPhongMaterial({ color: 0x0088ff }));
            wings.position.z = 0.5;
            player.add(wings);
            player.position.y = 1.2;
            scene.add(player);

            // Starfield
            const starGeo = new THREE.BufferGeometry();
            const starPos = new Float32Array(2000 * 3);
            for(let i=0; i<2000 * 3; i++) starPos[i] = (Math.random() - 0.5) * 400;
            starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
            scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.1 })));

            // Controls
            const handleInput = (x) => targetX = ((x / window.innerWidth) * 2 - 1) * 11;
            window.addEventListener('mousemove', e => handleInput(e.clientX));
            window.addEventListener('touchmove', e => {
                e.preventDefault();
                handleInput(e.touches[0].clientX);
            }, { passive: false });

            document.getElementById('start-btn').onclick = startGame;
            document.getElementById('restart-btn').onclick = () => {
                document.getElementById('game-over-screen').classList.add('hidden');
                obstacles.forEach(o => scene.remove(o));
                obstacles = [];
                setAiTarget();
                startGame();
            };

            animate();
        }

        function startGame() {
            document.getElementById('start-screen').classList.add('hidden');
            isPlaying = true;
            score = 0; speed = 0.6;
            document.getElementById('current-score').innerText = "0";
        }

        function spawn() {
            const h = Math.random() > 0.5 ? 4 : 2;
            const mesh = new THREE.Mesh(
                new THREE.BoxGeometry(h > 3 ? 1.2 : 2, h, 2),
                new THREE.MeshPhongMaterial({ color: 0xff0033, emissive: 0x440000 })
            );
            mesh.position.set((Math.random()-0.5)*22, h/2, -100);
            scene.add(mesh);
            obstacles.push(mesh);
        }

        function animate() {
            requestAnimationFrame(animate);
            if(isPlaying) {
                player.position.x += (targetX - player.position.x) * 0.1;
                player.rotation.z = (player.position.x - targetX) * 0.05;

                if(Math.random() < 0.035) spawn(); 

                for(let i = obstacles.length - 1; i >= 0; i--) {
                    obstacles[i].position.z += speed;
                    
                    const pBox = new THREE.Box3().setFromObject(player).expandByScalar(-0.5); 
                    const oBox = new THREE.Box3().setFromObject(obstacles[i]);

                    if(pBox.intersectsBox(oBox)) {
                        endGame();
                        break;
                    }

                    if(obstacles[i].position.z > 20) {
                        scene.remove(obstacles[i]);
                        obstacles.splice(i, 1);
                        score += 5; // Reduced score increment
                        speed += 0.0015;
                        document.getElementById('current-score').innerText = score;
                    }
                }
                grid.position.z = (grid.position.z + speed) % 6.66;
            }
            renderer.render(scene, camera);
        }

        function endGame() {
            isPlaying = false;
            if(score > highScore) {
                highScore = score;
                localStorage.setItem('neonRunnerBest', highScore);
                document.getElementById('high-score-val').innerText = highScore;
                document.getElementById('best-val-start').innerText = highScore;
            }
            document.getElementById('final-score-val').innerText = score;
            document.getElementById('game-over-screen').classList.remove('hidden');
            
            const advice = score < highScore ? "Keep practicing, Pilot. You can beat your record!" : "New Record! Exceptional flight data recorded.";
            document.getElementById('ai-post-analysis').innerText = advice;
            speak(advice);
        }

        window.onload = init;
