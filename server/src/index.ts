import { app } from './app';
import { config } from './config';

app.listen(config.PORT, () => {
  console.log(`SeaMaps server listening on http://localhost:${config.PORT}`);
});
